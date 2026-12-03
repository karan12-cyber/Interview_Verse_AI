import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Lock } from 'lucide-react';
import { authService } from '../../services/authService';
import './LoginPage.css';

function ResetPasswordPage() {
  const { token } = useParams();
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!token) {
      setError('Reset token is missing from the URL.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setError('');
    setIsLoading(true);

    try {
      await authService.resetPassword(token, password, confirmPassword);
      setIsSubmitted(true);
      setTimeout(() => {
        navigate('/login');
      }, 2000);
    } catch (err) {
      setError(err.message || 'Unable to reset password. The link may be invalid or expired.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <motion.div
      className="login-container"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.4 }}
    >
      <div className="login-wrapper" style={{ gridTemplateColumns: '1fr', maxWidth: '480px', minHeight: 'auto' }}>
        <div className="login-form-panel" style={{ padding: '2.5rem' }}>
          <div className="login-card" style={{ maxWidth: '100%' }}>
            <div className="login-card-top-nav">
              <Link to="/login" className="login-back-button">
                <ArrowLeft size={16} />
                <span>Back to Login</span>
              </Link>
            </div>

            <div className="login-card-header">
              <h2 className="login-card-title">Create new password</h2>
              <p className="login-card-subtitle">
                Choose a strong password for your InterviewVerse AI account.
              </p>
            </div>

            {error && <div className="login-alert login-alert--error">{error}</div>}

            {isSubmitted ? (
              <motion.div
                className="auth-success-message"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                style={{ textAlign: 'center', padding: '1.5rem 0' }}
              >
                <div style={{ display: 'inline-flex', padding: '0.75rem', borderRadius: '50%', background: '#ecfdf5', color: '#10b981', marginBottom: '1rem' }}>
                  <CheckCircle2 size={36} />
                </div>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 600, color: '#192957', marginBottom: '0.5rem' }}>
                  Password updated
                </h3>
                <p style={{ fontSize: '0.875rem', color: '#64748b', lineHeight: 1.5, marginBottom: '1.5rem' }}>
                  Your password has been reset successfully. Redirecting you to Sign In...
                </p>
                <Link to="/login" className="login-submit-btn" style={{ textDecoration: 'none' }}>
                  Sign In Now
                </Link>
              </motion.div>
            ) : (
              <form className="login-form" onSubmit={handleSubmit} noValidate>
                <div className="login-field">
                  <label htmlFor="new-password" className="login-field-label">
                    New Password
                  </label>
                  <div className="login-input-box">
                    <Lock size={18} className="login-field-icon" />
                    <input
                      id="new-password"
                      type={showPassword ? 'text' : 'password'}
                      className="login-input"
                      placeholder="Enter new password (min. 6 characters)"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setError('');
                      }}
                      autoComplete="new-password"
                      disabled={isLoading}
                      required
                    />
                    <button
                      type="button"
                      className="login-pwd-toggle"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>

                <div className="login-field">
                  <label htmlFor="confirm-new-password" className="login-field-label">
                    Confirm New Password
                  </label>
                  <div className="login-input-box">
                    <Lock size={18} className="login-field-icon" />
                    <input
                      id="confirm-new-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      className="login-input"
                      placeholder="Confirm your new password"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        setError('');
                      }}
                      autoComplete="new-password"
                      disabled={isLoading}
                      required
                    />
                    <button
                      type="button"
                      className="login-pwd-toggle"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                    >
                      {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>

                <motion.button
                  type="submit"
                  className="login-submit-btn"
                  disabled={isLoading}
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.99 }}
                >
                  {isLoading ? 'Resetting Password...' : 'Reset Password'}
                </motion.button>
              </form>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

export default ResetPasswordPage;
