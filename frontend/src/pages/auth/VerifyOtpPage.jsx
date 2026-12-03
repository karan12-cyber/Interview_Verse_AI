import { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  Brain,
  CheckCircle2,
  Clock,
  LineChart,
  Mail,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { authService } from '../../services/authService';
import { verifyOtpUser } from '../../store/authSlice';
import './RegisterPage.css';

function VerifyOtpPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  const [searchParams] = useSearchParams();

  const initialEmail =
    location.state?.email ||
    searchParams.get('email') ||
    sessionStorage.getItem('pending_reg_email') ||
    '';

  const [email, setEmail] = useState(initialEmail);
  const [otpCode, setOtpCode] = useState('');
  const [developmentOtp, setDevelopmentOtp] = useState(location.state?.developmentOtp || '');
  const [resendTimer, setResendTimer] = useState(initialEmail ? 30 : 0);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [successMessage, setSuccessMessage] = useState(location.state?.message || '');
  const [isLoading, setIsLoading] = useState(false);

  const canResend = resendTimer === 0;

  useEffect(() => {
    if (resendTimer <= 0) return undefined;
    const interval = setInterval(() => {
      setResendTimer((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [resendTimer]);

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    const errs = {};
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!email.trim() || !emailRegex.test(email.trim())) {
      errs.email = 'Please enter a valid registered email address.';
    }
    if (!/^\d{6}$/.test(otpCode.trim())) {
      errs.otp = 'Please enter a valid 6-digit numerical code.';
    }

    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }

    setIsLoading(true);
    setServerError('');
    setSuccessMessage('');

    try {
      await dispatch(
        verifyOtpUser({
          email: email.trim(),
          otp: otpCode.trim(),
        })
      ).unwrap();

      setSuccessMessage('Account verified successfully! Redirecting...');
      setTimeout(() => {
        navigate('/dashboard');
      }, 600);
    } catch (err) {
      setServerError(err.message || 'Invalid or expired verification code.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (!canResend || isLoading) return;
    if (!email.trim()) {
      setErrors({ email: 'Please enter your registered email address.' });
      return;
    }

    setIsLoading(true);
    setServerError('');
    setSuccessMessage('');

    try {
      const result = await authService.resendOtp(email.trim());
      setSuccessMessage(result.message || 'New verification code sent.');
      setDevelopmentOtp(result.developmentOtp || '');
      setResendTimer(30);
    } catch (err) {
      setServerError(err.message || 'Failed to resend code. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <motion.div
      className="register-container"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.4 }}
    >
      <div className="register-wrapper">
        <motion.div
          className="register-brand-panel"
          initial={{ opacity: 0, x: -25 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
        >
          <Link to="/" className="register-brand-link" title="Return to Home">
            <span className="register-brand-badge" aria-hidden="true">IV</span>
            <span className="register-brand-name">InterviewVerse AI</span>
          </Link>

          <div className="register-intro-content">
            <span className="register-pill">
              <Sparkles size={14} className="register-pill-icon" />
              Account Verification
            </span>
            <h1 className="register-intro-title">Confirm Your Email Address</h1>
            <p className="register-intro-tagline">
              One quick verification step before unlocking your AI interview workspace.
            </p>
            <p className="register-intro-desc">
              Enter the 6-digit code delivered to your email inbox. Codes remain valid for 5 minutes.
            </p>
          </div>

          <div className="register-highlights">
            <div className="highlight-item">
              <div className="highlight-icon-wrap highlight-icon-wrap--blue">
                <Brain size={18} />
              </div>
              <div>
                <span className="highlight-title">AI-Powered Mock Interviews</span>
                <span className="highlight-desc">Adaptive questions by seniority & domain</span>
              </div>
            </div>

            <div className="highlight-item">
              <div className="highlight-icon-wrap highlight-icon-wrap--green">
                <CheckCircle2 size={18} />
              </div>
              <div>
                <span className="highlight-title">Personalized Feedback</span>
                <span className="highlight-desc">Actionable STAR scoring & weakness alerts</span>
              </div>
            </div>

            <div className="highlight-item">
              <div className="highlight-icon-wrap highlight-icon-wrap--purple">
                <LineChart size={18} />
              </div>
              <div>
                <span className="highlight-title">Track Your Progress</span>
                <span className="highlight-desc">Comprehensive growth charts & interview history</span>
              </div>
            </div>
          </div>
        </motion.div>

        <motion.div
          className="register-form-panel"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.1, ease: 'easeOut' }}
        >
          <div className="register-card">
            <div className="register-card-top-nav">
              <Link to="/register" className="register-back-button">
                <ArrowLeft size={16} />
                <span>Back to Register</span>
              </Link>
            </div>

            <AnimatePresence>
              {serverError && (
                <motion.div
                  className="register-alert register-alert--error"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                >
                  <span>{serverError}</span>
                </motion.div>
              )}

              {successMessage && (
                <motion.div
                  className="register-alert register-alert--success"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                >
                  <CheckCircle2 size={16} />
                  <span>{successMessage}</span>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="otp-verification-panel">
              <div className="otp-icon-wrap">
                <ShieldCheck size={36} />
              </div>
              <h2 className="register-card-title">Verify Your Email</h2>
              <p className="register-card-subtitle">
                Enter the 6-digit verification code sent to{' '}
                {email ? <strong className="otp-recipient-email">{email}</strong> : 'your email'}.
              </p>
              {developmentOtp && (
                <div className="register-alert register-alert--success" role="status">
                  <CheckCircle2 size={16} />
                  <span>Development OTP: <strong>{developmentOtp}</strong></span>
                </div>
              )}

              <form className="register-form" onSubmit={handleVerifyOtp} noValidate>
                <div className="register-field">
                  <label htmlFor="verify-email" className="register-field-label">
                    Registered Email
                  </label>
                  <div
                    className={`register-input-box ${
                      errors.email ? 'register-input-box--error' : ''
                    }`}
                  >
                    <Mail size={18} className="register-field-icon" />
                    <input
                      id="verify-email"
                      type="email"
                      className="register-input"
                      placeholder="Enter your email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setErrors((prev) => ({ ...prev, email: '' }));
                        setServerError('');
                      }}
                      disabled={isLoading}
                      required
                    />
                  </div>
                  {errors.email && <span className="register-error-text">{errors.email}</span>}
                </div>

                <div className="register-field">
                  <label htmlFor="verify-otp-input" className="register-field-label">
                    Enter 6-Digit Code
                  </label>
                  <div
                    className={`register-input-box ${
                      errors.otp ? 'register-input-box--error' : ''
                    }`}
                  >
                    <input
                      id="verify-otp-input"
                      type="text"
                      maxLength="6"
                      className="register-input otp-number-input"
                      placeholder="••••••"
                      value={otpCode}
                      onChange={(e) => {
                        setOtpCode(e.target.value.replace(/\D/g, ''));
                        setErrors((prev) => ({ ...prev, otp: '' }));
                        setServerError('');
                      }}
                      autoFocus
                      disabled={isLoading}
                      required
                    />
                  </div>
                  {errors.otp && <span className="register-error-text">{errors.otp}</span>}
                </div>

                <motion.button
                  type="submit"
                  className="register-submit-btn"
                  disabled={isLoading || otpCode.length !== 6}
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.99 }}
                >
                  {isLoading ? (
                    <span className="btn-spinner-wrap">
                      <span className="btn-spinner" />
                      Verifying code...
                    </span>
                  ) : (
                    'Verify & Continue'
                  )}
                </motion.button>
              </form>

              <div className="otp-resend-row">
                {canResend ? (
                  <button
                    type="button"
                    className="otp-resend-btn"
                    onClick={handleResendOtp}
                    disabled={isLoading}
                  >
                    <RotateCcw size={14} />
                    <span>Resend Verification Code</span>
                  </button>
                ) : (
                  <span className="otp-timer-text">
                    <Clock size={14} />
                    Resend code in {resendTimer}s
                  </span>
                )}
              </div>

              <div className="otp-back-row">
                <Link to="/login" className="otp-back-link">
                  Already verified? Sign In
                </Link>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}

export default VerifyOtpPage;
