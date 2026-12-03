const passport = require('passport');
const { Strategy: GoogleStrategy } = require('passport-google-oauth20');
const User = require('../models/User');

function isGoogleOAuthConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

/**
 * Find or create a MongoDB user from a verified Google profile.
 */
async function upsertGoogleUser({ googleId, email, name, avatarUrl }) {
  if (!email) {
    throw new Error('Google account did not provide an email address.');
  }

  const normalizedEmail = email.trim().toLowerCase();
  let user = await User.findOne({ $or: [{ googleId }, { email: normalizedEmail }] });

  if (user) {
    if (user.status === 'suspended') {
      throw new Error('Your account has been suspended.');
    }

    let updated = false;
    if (!user.googleId && googleId) {
      user.googleId = googleId;
      updated = true;
    }
    if (!user.isVerified) {
      user.isVerified = true;
      updated = true;
    }
    if (user.status !== 'active') {
      user.status = 'active';
      updated = true;
    }
    if (!user.avatarUrl && avatarUrl) {
      user.avatarUrl = avatarUrl;
      updated = true;
    }
    if (updated) {
      await user.save();
    }
    return user;
  }

  user = await User.create({
    name: (name || normalizedEmail.split('@')[0]).trim(),
    email: normalizedEmail,
    googleId,
    avatarUrl: avatarUrl || null,
    isVerified: true,
    status: 'active',
    role: 'student',
    targetRole: 'Software Engineer (General)',
  });

  return user;
}

/**
 * Configure Passport Google OAuth 2.0 strategy when credentials exist.
 */
function configurePassport() {
  if (!isGoogleOAuthConfigured()) {
    return false;
  }

  const callbackURL =
    process.env.GOOGLE_CALLBACK_URL || 'http://localhost:5000/api/auth/google/callback';

  passport.use(
    new GoogleStrategy(
      {
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL,
      },
      async (_accessToken, _refreshToken, profile, done) => {
        try {
          const email = profile.emails && profile.emails[0] ? profile.emails[0].value : null;
          const avatarUrl = profile.photos && profile.photos[0] ? profile.photos[0].value : null;

          const user = await upsertGoogleUser({
            googleId: profile.id,
            email,
            name: profile.displayName,
            avatarUrl,
          });

          return done(null, user);
        } catch (err) {
          return done(err, null);
        }
      }
    )
  );

  return true;
}

module.exports = {
  passport,
  configurePassport,
  isGoogleOAuthConfigured,
  upsertGoogleUser,
};
