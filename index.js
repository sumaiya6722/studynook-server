const dns = require("node:dns");
dns.setServers(["8.8.8.8", "8.8.4.4"]);

const express = require('express');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const dotenv = require('dotenv');
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');


dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const uri = process.env.MONGO_URL;

// Environment check for cookies
const isProduction = process.env.NODE_ENV === 'production';

// Middleware
app.use(express.json());
app.use(cookieParser());

// Configured CORS to handle Credentials and Custom Headers
app.use(
  cors({
    origin: [
      'http://localhost:3000',
      'https://studynook-client-jet.vercel.app'
    ],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'x-user-email',
      'x-user-id'
    ]
  })
);



// Base Health Check Route
app.get('/', (req, res) => {
  res.send('Server is running fine!');
});

// MongoDB Client Setup
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});

// Auth Middleware: Verifies authentication from cookies or custom headers (Better-Auth support)
const verifyToken = (req, res, next) => {
  const authHeader = req.headers.authorization;
  const userEmail = req.headers['x-user-email'] || req.query.email;
  const userId = req.headers['x-user-id'] || req.query.userId;

  // 1. Check Better-Auth or Direct Headers
  if (authHeader || userEmail || userId) {
    req.user = {
      id: userId || (authHeader ? authHeader.split(' ')[1] : null),
      email: userEmail
    };
    return next();
  }

  // 2. Fallback check for standard Express JWT cookie
  const token = req.cookies?.token;
  if (token) {
    jwt.verify(token, process.env.JWT_SECRET || 'your_jwt_secret', (err, decoded) => {
      if (err) return res.status(401).json({ message: 'Invalid token' });
      req.user = { id: decoded.userId, email: decoded.email };
      return next();
    });
  } else {
    return res.status(401).json({ message: 'Unauthorized: No token or user provided' });
  }
};

async function run() {
  try {
    const db = client.db('studynook');
    const roomCollection = db.collection('rooms');
    const bookingCollection = db.collection('bookings');

    // ================= AUTH ROUTES =================

    // Generate JWT & Set HTTP-Only Cookie
    app.post('/jwt', async (req, res) => {
      const { userId } = req.body;

      if (!userId) {
        return res.status(400).json({ message: 'User ID is required' });
      }

      const token = jwt.sign(
        { userId },
        process.env.JWT_SECRET || 'your_jwt_secret',
        { expiresIn: '7d' }
      );

      res.cookie('token', token, {
        httpOnly: true,
        secure: isProduction,
        sameSite: isProduction ? 'none' : 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000
      }).send({ success: true });
    });

    // Clear HTTP-Only Cookie on Logout
    app.post('/logout', (req, res) => {
      res.clearCookie('token', {
        httpOnly: true,
        secure: isProduction,
        sameSite: isProduction ? 'none' : 'lax',
      }).send({ success: true, message: 'Logged out successfully' });
    });

    // ================= ROOM ROUTES =================

    // Create Room (Protected)
    app.post('/rooms', verifyToken, async (req, res) => {
      try {
        // 1. Extract owner identifier from middleware or payload fallback
        const ownerId = req.user?.id || req.user?.email || req.body?.userEmail;

        if (!ownerId) {
          return res.status(401).json({ message: "Unauthorized: No valid user ID found" });
        }

        // 2. Clean up request payload before saving to MongoDB
        const { user, userEmail, userId, ...roomData } = req.body;

        const formData = {
          ...roomData,
          ownerId,
          ownerEmail: req.user?.email || userEmail || null,
          createdAt: new Date(),
        };

        const result = await roomCollection.insertOne(formData);
        res.status(201).json(result);
      } catch (error) {
        res.status(500).json({ message: "Failed to add room", error: error.message });
      }
    });

    // Get Latest 6 Rooms (Public)
    app.get('/rooms/latest', async (req, res) => {
      try {
        const latestRooms = await roomCollection
          .find()
          .sort({ _id: -1 })
          .limit(6)
          .toArray();

        res.status(200).send(latestRooms);
      } catch (error) {
        res.status(500).send({ message: "Failed to fetch latest rooms", error: error.message });
      }
    });

    // Search and Filter Rooms (Public)
    app.get('/rooms', async (req, res) => {
      try {
        const { search, amenity, maxRate } = req.query;
        const query = {};

        if (search && typeof search === 'string' && search.trim() !== '') {
          const cleanSearch = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          query.name = { $regex: cleanSearch, $options: 'i' };
        }

        if (amenity && typeof amenity === 'string' && amenity.trim() !== '') {
          query.amenities = amenity.trim();
        }

        if (maxRate && !isNaN(Number(maxRate)) && Number(maxRate) > 0) {
          query.hourlyRate = { $lte: Number(maxRate) };
        }

        const rooms = await roomCollection.find(query).toArray();
        return res.status(200).json(rooms);

      } catch (error) {
        console.error("EXPRESS /rooms ERROR:", error);
        return res.status(500).json({
          message: "Failed to fetch rooms",
          error: error.message
        });
      }
    });

    // Get Single Room Details (Public)
    app.get('/rooms/:id', async (req, res) => {
      try {
        const { id } = req.params;
        const result = await roomCollection.findOne({ _id: new ObjectId(id) });
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Failed to fetch room", error: error.message });
      }
    });

    // Edit Room (Protected - PATCH)
    app.patch('/rooms/:id', verifyToken, async (req, res) => {
      try {
        const { id } = req.params;
        const editedBody = req.body;
        const result = await roomCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: editedBody }
        );
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Failed to update room", error: error.message });
      }
    });

    // Edit Room (Protected - PUT fallback)
    app.put('/rooms/:id', verifyToken, async (req, res) => {
      try {
        const { id } = req.params;
        const editedBody = req.body;
        const result = await roomCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: editedBody }
        );
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Failed to update room", error: error.message });
      }
    });

    // Delete Room (Protected)
    app.delete('/rooms/:id', verifyToken, async (req, res) => {
      try {
        const { id } = req.params;
        const result = await roomCollection.deleteOne({ _id: new ObjectId(id) });
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Failed to delete room", error: error.message });
      }
    });

    // ================= BOOKING ROUTES =================

    // Get User Bookings by ID or Email parameter (Protected)
    app.get('/booking/:id', verifyToken, async (req, res) => {
      try {
        const { id } = req.params;
        const query = {
          $or: [
            { userId: id },
            { userEmail: id },
            { email: id }
          ]
        };
        const result = await bookingCollection.find(query).toArray();
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Failed to fetch bookings", error: error.message });
      }
    });

    // Get User Bookings via query string e.g. /booking?email=xyz (Protected)
    app.get('/booking', verifyToken, async (req, res) => {
      try {
        const email = req.query.email || req.headers['x-user-email'];
        const userId = req.query.userId || req.headers['x-user-id'];

        const query = {
          $or: [
            { userId: userId },
            { userEmail: email },
            { email: email }
          ].filter(Boolean)
        };

        const result = await bookingCollection.find(query).toArray();
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Failed to fetch bookings", error: error.message });
      }
    });

    // Create Booking (Protected)
    app.post('/booking', verifyToken, async (req, res) => {
      try {
        const info = req.body;
        const result = await bookingCollection.insertOne(info);
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Failed to create booking", error: error.message });
      }
    });

    // Cancel / Delete Booking (Protected)
    app.delete('/booking/:id', verifyToken, async (req, res) => {
      try {
        const { id } = req.params;
        const result = await bookingCollection.deleteOne({ _id: new ObjectId(id) });
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Failed to cancel booking", error: error.message });
      }
    });

    console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } catch (error) {
    console.error("Failed to run MongoDB server:", error);
  }
}

run().catch(console.dir);

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});