const path = require('node:path');
const dotenv = require('dotenv');

// Resolve backend/.env from this file, not from the shell's current directory.
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });
