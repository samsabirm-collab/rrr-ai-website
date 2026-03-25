#!/bin/bash
echo "================================================"
echo " RRR AI Receptionists & Agents — Starting..."
echo "================================================"
command -v node >/dev/null 2>&1 || { echo "Node.js not found. Go to nodejs.org"; exit 1; }
[ ! -d "node_modules" ] && echo "Installing dependencies..." && npm install
[ ! -f ".env" ] && cp .env.example .env && echo "Created .env — fill in your Stripe keys!"
echo ""
echo "Server starting at http://localhost:3000"
echo ""
node server.js
