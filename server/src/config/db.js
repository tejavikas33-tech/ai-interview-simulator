
import dns from 'dns';
import mongoose from 'mongoose';

export const getMongoStatus = () => ({
  configured: Boolean(process.env.MONGODB_URI),
  connected: mongoose.connection.readyState === 1,
  state: mongoose.STATES[mongoose.connection.readyState] || 'disconnected'
});

const connectDB = async () => {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MongoDB Connection Failed: MONGODB_URI is not set in .env');
    process.exit(1);
  }

  // On Windows, Node's c-ares resolver can default to loopback DNS and refuse SRV lookups
  if (uri.startsWith('mongodb+srv://')) {
    const servers = dns.getServers();
    if (servers.length === 0 || servers.every((s) => s === '127.0.0.1' || s === '::1')) {
      dns.setServers(['8.8.8.8', '1.1.1.1']);
    }
  }

  try {
    await mongoose.connect(uri);
    console.log('MongoDB Atlas Connected Successfully');
  } catch (error) {
    console.error('MongoDB Connection Failed:', error.message);
    process.exit(1);
  }
};

export default connectDB;
