const mongoose = require('mongoose');

function getSafeConnectionFailure(error) {
  const code = error && error.code;
  const message = String((error && error.message) || '').toLowerCase();

  if (code === 18 || code === 8000 || message.includes('authentication failed')) {
    return 'MongoDB Atlas authentication failed. Check the database username and password in MONGODB_URI, and URL-encode any special characters in the password.';
  }

  if (
    message.includes('querysrv') ||
    message.includes('enotfound') ||
    message.includes('getaddrinfo')
  ) {
    return 'MongoDB Atlas hostname lookup failed. Verify the cluster hostname in MONGODB_URI and your DNS/network connection.';
  }

  if (
    message.includes('server selection') ||
    message.includes('timed out') ||
    message.includes('econnrefused')
  ) {
    return 'MongoDB Atlas could not be reached. Check Atlas Network Access allows this device IP address and that the cluster is running.';
  }

  return `Unable to connect to MongoDB${code ? ` (code: ${code})` : ''}.`;
}

/**
 * Connect to MongoDB using MONGODB_URI from environment variables.
 */
async function connectDB(uri = process.env.MONGODB_URI) {
  if (!uri) {
    throw new Error('MONGODB_URI is not configured in environment variables.');
  }

  if (uri.includes('<YOUR_ROTATED_PASSWORD>')) {
    throw new Error('MONGODB_URI still contains the password placeholder. Replace it locally with the rotated Atlas database-user password.');
  }

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  try {
    const conn = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000,
    });
    return conn.connection;
  } catch (error) {
    // Do not include the driver error text here: it can contain a connection URI.
    throw new Error(getSafeConnectionFailure(error));
  }
}

module.exports = { connectDB };
