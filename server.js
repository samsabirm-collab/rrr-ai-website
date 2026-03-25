require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const nodemailer = require('nodemailer');

const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ── Gmail transporter ──
const mailer = nodemailer.createTransport({
  service: 'gmail',
  auth: { user: 'samsabirm@gmail.com', pass: 'odvsgewb yzioblvy' }
});

// ── Plan → Stripe Price ID map ──
const PRICES = {
  Rayan:  process.env.STRIPE_PRICE_RAYAN,
  Romaan: process.env.STRIPE_PRICE_ROMAAN,
  Rohaan: process.env.STRIPE_PRICE_ROHAAN,
};

// ─────────────────────────────────────────────
//  POST /create-subscription  (Rayan monthly)
// ─────────────────────────────────────────────
app.post('/create-subscription', async (req, res) => {
  const { name, biz, email, phone, industry, plan, paymentMethodId } = req.body;
  try {
    // Create or find customer
    const existing = await stripe.customers.list({ email, limit: 1 });
    let customer = existing.data[0];
    if (customer) {
      await stripe.customers.update(customer.id, {
        payment_method: paymentMethodId,
        invoice_settings: { default_payment_method: paymentMethodId },
        metadata: { business: biz, phone, industry, plan }
      });
    } else {
      customer = await stripe.customers.create({
        name, email,
        payment_method: paymentMethodId,
        invoice_settings: { default_payment_method: paymentMethodId },
        metadata: { business: biz, phone, industry, plan }
      });
    }

    const priceId = PRICES[plan] || PRICES['Rayan'];
    const subscription = await stripe.subscriptions.create({
      customer: customer.id,
      items: [{ price: priceId }],
      expand: ['latest_invoice.payment_intent'],
    });

    const pi = subscription.latest_invoice?.payment_intent;
    if (pi && pi.status === 'requires_action') {
      return res.json({ requiresAction: true, clientSecret: pi.client_secret });
    }

    await notifyOwner(name, biz, email, phone, industry, plan, 'Subscription');
    await welcomeClient(email, name, plan);
    res.json({ success: true, subscriptionId: subscription.id });
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────
//  POST /create-payment  (Romaan one-time deposit)
// ─────────────────────────────────────────────
app.post('/create-payment', async (req, res) => {
  const { name, biz, email, phone, industry, plan, paymentMethodId, amount } = req.body;
  try {
    const customer = await stripe.customers.create({
      name, email,
      payment_method: paymentMethodId,
      invoice_settings: { default_payment_method: paymentMethodId },
      metadata: { business: biz, phone, industry, plan }
    });
    const intent = await stripe.paymentIntents.create({
      amount: amount * 100, // in cents
      currency: 'usd',
      customer: customer.id,
      payment_method: paymentMethodId,
      confirm: true,
      automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
      description: `RRR AI — ${plan} deposit`,
    });
    if (intent.status === 'requires_action') {
      return res.json({ requiresAction: true, clientSecret: intent.client_secret });
    }
    await notifyOwner(name, biz, email, phone, industry, plan, 'One-time deposit');
    await welcomeClient(email, name, plan);
    res.json({ success: true, paymentIntentId: intent.id });
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────
//  POST /lead  (no-Stripe fallback lead capture)
// ─────────────────────────────────────────────
app.post('/lead', async (req, res) => {
  const { name, biz, email, phone, industry, plan } = req.body;
  try {
    await notifyOwner(name, biz, email, phone, industry, plan, 'Lead (no payment)');
    res.json({ ok: true });
  } catch (e) {
    res.json({ ok: false });
  }
});

// ─────────────────────────────────────────────
//  Stripe Webhooks
// ─────────────────────────────────────────────
app.post('/webhook', express.raw({ type: 'application/json' }), (req, res) => {
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], process.env.STRIPE_WEBHOOK_SECRET);
  } catch (e) { return res.status(400).send(`Webhook Error: ${e.message}`); }

  if (event.type === 'invoice.payment_failed') {
    console.log('⚠️ Payment failed:', event.data.object.customer_email);
  }
  if (event.type === 'customer.subscription.deleted') {
    console.log('❌ Subscription cancelled:', event.data.object.id);
  }
  res.json({ received: true });
});

// ─────────────────────────────────────────────
//  Email helpers
// ─────────────────────────────────────────────
async function notifyOwner(name, biz, email, phone, industry, plan, type) {
  await mailer.sendMail({
    from: '"RRR AI Alerts" <samsabirm@gmail.com>',
    to: 'samsabirm@gmail.com',
    subject: `🔥 NEW CLIENT — ${plan} — ${biz}`,
    html: `
      <div style="font-family:sans-serif;background:#03060F;color:#F0F4FF;padding:32px;border-radius:10px;max-width:500px;">
        <h2 style="color:#3B82F6;margin-bottom:16px;">New Client Signed Up!</h2>
        <table style="width:100%;border-collapse:collapse;">
          <tr><td style="color:#6B7A99;padding:6px 0;font-size:13px;">Type</td><td style="color:#fff;font-weight:700;">${type}</td></tr>
          <tr><td style="color:#6B7A99;padding:6px 0;font-size:13px;">Plan</td><td style="color:#3B82F6;font-weight:700;">${plan}</td></tr>
          <tr><td style="color:#6B7A99;padding:6px 0;font-size:13px;">Name</td><td style="color:#fff;">${name}</td></tr>
          <tr><td style="color:#6B7A99;padding:6px 0;font-size:13px;">Business</td><td style="color:#fff;">${biz}</td></tr>
          <tr><td style="color:#6B7A99;padding:6px 0;font-size:13px;">Email</td><td style="color:#fff;">${email}</td></tr>
          <tr><td style="color:#6B7A99;padding:6px 0;font-size:13px;">Phone</td><td style="color:#fff;">${phone}</td></tr>
          <tr><td style="color:#6B7A99;padding:6px 0;font-size:13px;">Industry</td><td style="color:#fff;">${industry}</td></tr>
        </table>
        <p style="color:#6B7A99;font-size:12px;margin-top:20px;">RRR AI Receptionists & Agents</p>
      </div>
    `
  });
}

async function welcomeClient(email, name, plan) {
  const planColors = { Rayan: '#3B82F6', Romaan: '#F97316', Rohaan: '#8B5CF6' };
  const color = planColors[plan] || '#3B82F6';
  await mailer.sendMail({
    from: '"RRR AI" <samsabirm@gmail.com>',
    to: email,
    subject: `Welcome to RRR AI — Your Agent Is Being Deployed!`,
    html: `
      <div style="font-family:sans-serif;background:#03060F;color:#F0F4FF;padding:40px;border-radius:12px;max-width:560px;margin:0 auto;">
        <h1 style="color:${color};font-size:28px;margin-bottom:8px;">Welcome, ${name}! 🚀</h1>
        <p style="color:#9DAFC8;font-size:16px;line-height:1.7;margin-bottom:24px;">Your <strong style="color:#fff">${plan}</strong> agent is now being built and trained specifically for your business.</p>
        <div style="background:#070D1C;border:1px solid rgba(255,255,255,0.07);border-radius:10px;padding:24px;margin-bottom:24px;">
          <h3 style="color:${color};margin-bottom:14px;">What happens next:</h3>
          <p style="color:#9DAFC8;font-size:14px;line-height:2.2;">
            ✅ Within 2 hours — You'll receive an onboarding form<br/>
            ✅ Within 12 hours — Your agent is trained on your business<br/>
            ✅ Within 24 hours — Your agent goes LIVE<br/>
            ✅ You'll get a dashboard login to monitor everything
          </p>
        </div>
        <p style="color:#6B7A99;font-size:13px;">Questions? Call us directly: <strong style="color:#fff">(980) 704-0769</strong><br/>Or reply to this email.</p>
      </div>
    `
  });
}

// ── Serve index for all other routes ──
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`✅ RRR AI server running on port ${PORT}`));
