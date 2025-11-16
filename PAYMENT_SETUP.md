# Payment Integration Setup Guide

Your store is now ready to accept payments! Follow these steps to set up real payment processing.

## Step 1: Get Stripe Account
1. Go to [stripe.com](https://stripe.com)
2. Sign up for a free account
3. Navigate to Developers → API Keys
4. Copy your **Publishable Key** (starts with `pk_test_`)

## Step 2: Update Stripe Key
In `Order page.html`, find this line and replace `YOUR_STRIPE_KEY_HERE`:
```javascript
const stripe = Stripe('pk_test_YOUR_STRIPE_KEY_HERE');
```

Replace with your actual Stripe publishable key:
```javascript
const stripe = Stripe('pk_test_4eC39HqLyjWDarhtT657');
```

## Step 3: Set Up Backend Server (Node.js + Express)

Create a file `server.js` in your project:

```javascript
const express = require('express');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const app = express();

app.use(express.json());
app.use(express.static('.'));

// Process payment endpoint
app.post('/process-payment', async(req, res) => {
  try {
    const { paymentMethodId, amount, email, name } = req.body;

    // Create payment intent
    const paymentIntent = await stripe.paymentIntents.create({
      amount: amount,
      currency: 'usd',
      payment_method: paymentMethodId,
      confirm: true,
      return_url: 'http://localhost:3000/Homepage.html'
    });

    if(paymentIntent.status === 'succeeded'){
      // Payment successful - save order to your database
      const orderId = 'ORD-' + Date.now();
      
      res.json({
        success: true,
        orderId: orderId,
        message: 'Payment processed successfully'
      });
    } else {
      res.json({
        success: false,
        error: 'Payment failed. Please try again.'
      });
    }
  } catch(error){
    res.json({
      success: false,
      error: error.message
    });
  }
});

app.listen(3000, () => console.log('Server running on http://localhost:3000'));
```

## Step 4: Install Dependencies

```bash
npm init -y
npm install express stripe dotenv
```

## Step 5: Create Environment File

Create `.env` file:
```
STRIPE_SECRET_KEY=sk_test_YOUR_SECRET_KEY
PORT=3000
```

Get your Secret Key from Stripe Dashboard (Developers → API Keys → Secret Key)

## Step 6: Run Server

```bash
node server.js
```

Then open: `http://localhost:3000/Homepage.html`

## Features Already Implemented

✅ **Shopping Cart** - Add/remove items, persistent storage
✅ **Product Display** - Beautiful holographic cards with prices
✅ **Checkout Page** - Professional payment form
✅ **Cart Summary** - Review items before payment
✅ **Responsive Design** - Works on mobile and desktop

## Testing

Use Stripe test cards:
- **Success**: 4242 4242 4242 4242
- **Decline**: 4000 0000 0000 0002
- Any future date for expiry
- Any 3-digit CVC

## Next Steps

1. Stripe integration for real payments
2. Set up database to store orders
3. Add email receipts
4. Implement order tracking
5. Add shipping integration
