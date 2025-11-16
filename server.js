const express = require('express');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY || 'sk_test_YOUR_SECRET_KEY');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const app = express();

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));

// Store orders in memory (in production, use a database)
const orders = [];
const contactMessages = [];
const adCampaigns = [];
const socialAccounts = [];
const generatedVideos = []; // in-memory generated videos

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'Server is running' });
});

// Process payment endpoint
app.post('/process-payment', async(req, res) => {
  try {
    const { paymentMethodId, amount, customer } = req.body;

    // Validate inputs
    if(!paymentMethodId || !amount || !customer){
      return res.json({
        success: false,
        error: 'Missing required payment information'
      });
    }

    console.log('Processing payment for:', customer.email);
    console.log('Amount:', amount / 100, 'USD');

    // Create payment intent
    const paymentIntent = await stripe.paymentIntents.create({
      amount: Math.round(amount),
      currency: 'usd',
      payment_method: paymentMethodId,
      confirm: true,
      return_url: 'http://localhost:3000/Homepage.html',
      description: `Order from ${customer.name}`,
      receipt_email: customer.email,
      metadata: {
        customer_name: customer.name,
        customer_email: customer.email,
        customer_phone: customer.phone,
        shipping_street: customer.shipping.street,
        shipping_city: customer.shipping.city,
        shipping_state: customer.shipping.state,
        shipping_postal: customer.shipping.postal,
        shipping_country: customer.shipping.country
      }
    });

    // Check if payment was successful
    if(paymentIntent.status === 'succeeded'){
      // Generate order ID
      const orderId = 'ORD-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9).toUpperCase();
      
      // Store order
      const orderData = {
        orderId: orderId,
        paymentIntentId: paymentIntent.id,
        customer: customer,
        amount: amount / 100,
        status: 'completed',
        timestamp: new Date().toISOString()
      };
      
      orders.push(orderData);
      
      console.log('✓ Payment successful. Order ID:', orderId);
      
      res.json({
        success: true,
        orderId: orderId,
        message: 'Payment processed successfully',
        details: {
          amount: (amount / 100).toFixed(2),
          currency: 'USD',
          customer_name: customer.name,
          customer_email: customer.email
        }
      });
    } else if(paymentIntent.status === 'requires_action'){
      // Payment requires additional authentication
      res.json({
        success: false,
        error: 'Payment requires additional authentication. Please complete the authentication process.',
        clientSecret: paymentIntent.client_secret
      });
    } else {
      res.json({
        success: false,
        error: 'Payment was not successful. Please try again.'
      });
    }

  } catch(error){
    console.error('Payment error:', error.message);
    
    let errorMessage = 'Payment processing failed';
    
    // Handle specific Stripe errors
    if(error.type === 'StripeInvalidRequestError'){
      errorMessage = error.message;
    } else if(error.type === 'StripeCardError'){
      errorMessage = 'Card error: ' + error.message;
    } else if(error.type === 'StripeRateLimitError'){
      errorMessage = 'Too many requests. Please try again later.';
    } else if(error.type === 'StripeAuthenticationError'){
      errorMessage = 'Authentication failed. Please check your card details.';
    }

    res.json({
      success: false,
      error: errorMessage
    });
  }
});
 
// Log payment errors to file for easier debugging
const fs = require('fs');
function logPaymentError(details){
  try{
    const logLine = `${new Date().toISOString()} | ${details}\n`;
    fs.appendFileSync('/tmp/payment_errors.log', logLine);
  }catch(e){
    console.error('Failed to write payment log:', e.message);
  }
}

// Get all orders (for admin dashboard - add authentication in production)
app.get('/admin/orders', (req, res) => {
  res.json({
    total_orders: orders.length,
    total_revenue: orders.reduce((sum, order) => sum + order.amount, 0),
    orders: orders
  });
});

// Get single order
app.get('/admin/order/:orderId', (req, res) => {
  const order = orders.find(o => o.orderId === req.params.orderId);
  
  if(!order){
    return res.status(404).json({
      success: false,
      error: 'Order not found'
    });
  }
  
  res.json({
    success: true,
    order: order
  });
});

// Mark order as shipped
app.put('/admin/order/:orderId/ship', (req, res) => {
  const order = orders.find(o => o.orderId === req.params.orderId);
  
  if(!order){
    return res.status(404).json({
      success: false,
      error: 'Order not found'
    });
  }
  
  order.status = 'shipped';
  order.shippedAt = new Date().toISOString();
  
  console.log('✓ Order', req.params.orderId, 'marked as shipped');
  
  res.json({
    success: true,
    message: 'Order marked as shipped',
    order: order
  });
});

// Contact message endpoint
app.post('/contact', (req, res) => {
  try {
    const { name, email, phone, subject, message } = req.body;

    // Validate required fields
    if(!name || !email || !subject || !message){
      return res.json({
        success: false,
        error: 'Missing required fields'
      });
    }

    // Store contact message
    const contactData = {
      id: 'MSG-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9).toUpperCase(),
      name: name,
      email: email,
      phone: phone || 'N/A',
      subject: subject,
      message: message,
      timestamp: new Date().toISOString(),
      status: 'new'
    };

    contactMessages.push(contactData);
    
    console.log('✓ Contact message received from:', name, '(' + email + ')');

    res.json({
      success: true,
      message: 'Your message has been received. We will get back to you soon.',
      messageId: contactData.id
    });

  } catch(error){
    console.error('Contact error:', error.message);
    res.json({
      success: false,
      error: 'Failed to process contact message'
    });
  }
});

// Get all contact messages (admin only)
app.get('/admin/contact-messages', (req, res) => {
  res.json({
    total_messages: contactMessages.length,
    messages: contactMessages
  });
});

// ADS SYSTEM ENDPOINTS

// Connect social media accounts
app.post('/admin/ads/connect-accounts', (req, res) => {
  try {
    const { tiktok, instagram, youtube } = req.body;

    if(!tiktok || !instagram || !youtube){
      return res.json({
        success: false,
        error: 'Missing social media accounts'
      });
    }

    const accountData = {
      id: 'ACC-' + Date.now(),
      tiktok: tiktok,
      instagram: instagram,
      youtube: youtube,
      connectedAt: new Date().toISOString(),
      status: 'verified'
    };

    socialAccounts.push(accountData);
    console.log('✓ Social accounts connected:', { tiktok, instagram, youtube });

    res.json({
      success: true,
      message: 'Social media accounts connected successfully',
      accountId: accountData.id
    });
  } catch(error){
    console.error('Account connection error:', error.message);
    res.json({
      success: false,
      error: 'Failed to connect accounts'
    });
  }
});

// Search for videos
app.post('/admin/ads/search-videos', (req, res) => {
  try {
    const { product } = req.body;

    if(!product){
      return res.json({
        success: false,
        error: 'Product name required'
      });
    }

    // Mock video search results
    const mockVideos = [
      { id: 1, title: 'Unboxing ' + product, platform: 'TikTok', views: '245K', duration: '2:15', thumbnail: '📦' },
      { id: 2, title: 'Review: Best ' + product + ' Ever', platform: 'YouTube', views: '189K', duration: '5:42', thumbnail: '⭐' },
      { id: 3, title: product + ' vs Competitors', platform: 'Instagram', views: '512K', duration: '8:30', thumbnail: '🏆' },
      { id: 4, title: 'Why I love this ' + product, platform: 'TikTok', views: '94K', duration: '3:18', thumbnail: '❤️' },
    ];

    console.log('✓ Video search completed for:', product);

    res.json({
      success: true,
      videos: mockVideos,
      totalResults: mockVideos.length
    });
  } catch(error){
    console.error('Video search error:', error.message);
    res.json({
      success: false,
      error: 'Failed to search videos'
    });
  }
});

// Generate a video (placeholder implementation)
app.post('/admin/ads/generate-video', (req, res) => {
  try {
    const { captions, effects, audio, duration, ratio } = req.body;

    // Validate minimal inputs
    if(!captions || !duration || !ratio){
      return res.status(400).json({ success: false, error: 'Missing generation parameters' });
    }

    const id = 'VID-' + Date.now() + '-' + Math.random().toString(36).substr(2,6).toUpperCase();
    const filename = `generated_${id}_${ratio}.mp4`;
    const filePath = path.join(__dirname, 'videos', filename);

    // Create a placeholder file on disk (in production, render with ffmpeg)
    const content = `Generated video placeholder\nID: ${id}\nRatio: ${ratio}\nDuration: ${duration}s\nEffects: ${effects}\nAudio: ${audio}\nCaptions: ${captions}`;
    require('fs').writeFileSync(filePath, content);

    const videoObj = {
      id,
      filename,
      filePath,
      captions,
      effects,
      audio,
      duration,
      ratio,
      createdAt: new Date().toISOString()
    };

    generatedVideos.push(videoObj);

    console.log('✓ Video generated (placeholder):', id, filename);

    res.json({ success: true, video: videoObj, downloadUrl: `/admin/ads/videos/${id}/download` });
  } catch (err) {
    console.error('Generate video error:', err.message);
    res.status(500).json({ success: false, error: 'Video generation failed' });
  }
});

// List generated videos
app.get('/admin/ads/videos', (req, res) => {
  res.json({ total: generatedVideos.length, videos: generatedVideos });
});

// Download generated video file
app.get('/admin/ads/videos/:videoId/download', (req, res) => {
  try {
    const { videoId } = req.params;
    const vid = generatedVideos.find(v => v.id === videoId);
    if(!vid) return res.status(404).json({ success: false, error: 'Video not found' });

    if(!require('fs').existsSync(vid.filePath)){
      // Fallback to placeholder
      return res.download(path.join(__dirname, 'videos', 'placeholder.mp4'), vid.filename);
    }

    return res.download(vid.filePath, vid.filename);
  } catch(err){
    console.error('Download generated video error:', err.message);
    return res.status(500).json({ success: false, error: 'Failed to download video' });
  }
});

// Publish (upload) generated video to a social platform (mock)
app.post('/admin/ads/publish', (req, res) => {
  try{
    const { videoId, platform } = req.body;
    if(!videoId || !platform){
      return res.status(400).json({ success: false, error: 'Missing videoId or platform' });
    }

    const vid = generatedVideos.find(v => v.id === videoId);
    if(!vid) return res.status(404).json({ success: false, error: 'Video not found' });

    // Simulate upload and return a fake post URL
    const postUrl = `https://mock.${platform.toLowerCase()}.com/post/${videoId}`;
    console.log(`✓ Mock uploaded video ${videoId} to ${platform}: ${postUrl}`);

    return res.json({ success: true, platform, postUrl });
  } catch(err){
    console.error('Publish error:', err.message);
    return res.status(500).json({ success: false, error: 'Failed to publish video' });
  }
});

// Create ad campaign
app.post('/admin/ads/campaign', (req, res) => {
  try {
    const { name, budget, duration, platforms, product } = req.body;

    if(!name || !budget || !duration || !platforms){
      return res.json({
        success: false,
        error: 'Missing campaign details'
      });
    }

    const campaignData = {
      id: 'CAM-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9).toUpperCase(),
      name: name,
      budget: parseFloat(budget),
      duration: parseInt(duration),
      platforms: platforms,
      product: product || 'All Products',
      status: 'active',
      createdAt: new Date().toISOString(),
      impressions: Math.floor(Math.random() * 50000),
      clicks: Math.floor(Math.random() * 5000),
      conversions: Math.floor(Math.random() * 500)
    };

    adCampaigns.push(campaignData);
    console.log('✓ Ad campaign created:', campaignData.id, '-', name);

    res.json({
      success: true,
      message: 'Campaign launched successfully',
      campaign: campaignData
    });
  } catch(error){
    console.error('Campaign creation error:', error.message);
    res.json({
      success: false,
      error: 'Failed to create campaign'
    });
  }
});

// Get all campaigns
app.get('/admin/ads/campaigns', (req, res) => {
  res.json({
    total_campaigns: adCampaigns.length,
    campaigns: adCampaigns,
    total_spend: adCampaigns.reduce((sum, c) => sum + c.budget, 0),
    total_impressions: adCampaigns.reduce((sum, c) => sum + c.impressions, 0)
  });
});

// Get campaign analytics
app.get('/admin/ads/campaign/:campaignId', (req, res) => {
  const campaign = adCampaigns.find(c => c.id === req.params.campaignId);

  if(!campaign){
    return res.status(404).json({
      success: false,
      error: 'Campaign not found'
    });
  }

  res.json({
    success: true,
    campaign: campaign,
    analytics: {
      roi: ((campaign.conversions * 50) / campaign.budget * 100).toFixed(2) + '%',
      cpc: (campaign.budget / campaign.clicks).toFixed(2),
      ctr: ((campaign.clicks / campaign.impressions) * 100).toFixed(2) + '%'
    }
  });
});

// Download a mock video file (placeholder)
app.get('/admin/ads/download-video/:videoId', (req, res) => {
  try {
    const { videoId } = req.params;
    const filename = `video_${videoId}.mp4`;

    // Create a small placeholder buffer to download as .mp4 file (demo only)
    const content = Buffer.from(`This is a placeholder video file for video id ${videoId}.`);

    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', 'video/mp4');
    return res.send(content);
  } catch (err) {
    console.error('Download error:', err.message);
    return res.status(500).json({ success: false, error: 'Failed to prepare download' });
  }
});

// Delete an existing campaign
app.delete('/admin/ads/campaign/:campaignId', (req, res) => {
  try {
    const { campaignId } = req.params;
    const idx = adCampaigns.findIndex(c => c.id === campaignId);
    if (idx === -1) {
      return res.status(404).json({ success: false, error: 'Campaign not found' });
    }

    const removed = adCampaigns.splice(idx, 1)[0];
    console.log('✖ Ad campaign removed:', removed.id, '-', removed.name);

    return res.json({ success: true, message: 'Campaign removed', campaign: removed });
  } catch (err) {
    console.error('Delete campaign error:', err.message);
    return res.status(500).json({ success: false, error: 'Failed to delete campaign' });
  }
});

// Webhook endpoint for Stripe events
app.post('/webhook', express.raw({type: 'application/json'}), async(req, res) => {
  const sig = req.headers['stripe-signature'];
  const endpointSecret = process.env.STRIPE_WEBHOOK_SECRET || 'whsec_YOUR_WEBHOOK_SECRET';

  let event;

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, endpointSecret);
  } catch(err){
    console.log('Webhook signature verification failed:', err.message);
    return res.sendStatus(400);
  }

  // Handle the event
  switch(event.type){
    case 'payment_intent.succeeded':
      const paymentIntent = event.data.object;
      console.log('PaymentIntent for', paymentIntent.amount, 'was successful!');
      break;
    case 'payment_intent.payment_failed':
      const failedPayment = event.data.object;
      console.log('Payment failed:', failedPayment.last_payment_error.message);
      break;
  }

  res.json({received: true});
});

// Serve static files
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'Homepage.html'));
});

// Start server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log('');
  console.log('╔════════════════════════════════════════╗');
  console.log('║   PrimeAssistStore.com Server Running  ║');
  console.log('║   Local: http://localhost:' + PORT + '                 ║');
  console.log('║   Site: https://PrimeAssistStore.com           ║');
  console.log('║   Ready to accept payments!            ║');
  console.log('╚════════════════════════════════════════╝');
  console.log('');
  console.log('Stripe Key:', process.env.STRIPE_SECRET_KEY ? '✓ Loaded' : '✗ Missing');
  console.log('Database: In-Memory (Orders stored temporarily)');
  console.log('');
  console.log('Available endpoints:');
  console.log('  POST /process-payment - Process card payments');
  console.log('  GET  /admin/orders - View all orders');
  console.log('  GET  /admin/order/:orderId - View specific order');
  console.log('  PUT  /admin/order/:orderId/ship - Mark order as shipped');
  console.log('  POST /contact - Submit contact message');
  console.log('  GET  /admin/contact-messages - View all contact messages');
  console.log('  POST /admin/ads/connect-accounts - Connect social media');
  console.log('  POST /admin/ads/search-videos - Search for videos');
  console.log('  POST /admin/ads/campaign - Create ad campaign');
  console.log('  GET  /admin/ads/campaigns - View all campaigns');
  console.log('  GET  /admin/ads/campaign/:id - Get campaign analytics');
  console.log('  POST /admin/ads/generate-video - Generate video (placeholder)');
  console.log('  GET  /admin/ads/videos - List generated videos');
  console.log('  GET  /admin/ads/videos/:videoId/download - Download generated video');
  console.log('  POST /admin/ads/publish - Publish generated video (mock)');
  console.log('  GET  /admin/ads/download-video/:videoId - Download mock original video');
  console.log('  DELETE /admin/ads/campaign/:campaignId - Remove ad campaign');
  console.log('  POST /webhook - Stripe webhook');
  console.log('');
});
