require('dotenv').config();

const crypto = require('crypto');
const { connectDB } = require('../config/db');

async function verifyDatabase() {
  let connection;
  let collection;

  try {
    connection = await connectDB();
    const checkCollectionName = `__connection_check_${crypto.randomUUID().replace(/-/g, '')}`;
    collection = connection.db.collection(checkCollectionName);

    const writeResult = await collection.insertOne({
      purpose: 'InterviewVerse AI MongoDB connectivity check',
      createdAt: new Date(),
    });
    const readResult = await collection.findOne({ _id: writeResult.insertedId });

    if (!readResult) {
      throw new Error('MongoDB read-after-write verification failed.');
    }

    // Clean up the uniquely named temporary collection after the successful check.
    await collection.drop();
    collection = null;

    console.log(`[database] Atlas read/write verification passed (database: ${connection.name}).`);
  } catch (error) {
    console.error('[database] Atlas read/write verification failed:', error.message);
    process.exitCode = 1;
  } finally {
    if (collection) {
      try {
        await collection.drop();
      } catch {
        // Best-effort cleanup only; the collection name is random and contains no application data.
      }
    }
    if (connection) {
      await connection.close();
    }
  }
}

verifyDatabase();
