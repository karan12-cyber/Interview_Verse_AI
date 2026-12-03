import { useEffect, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { BriefcaseBusiness, Camera, GraduationCap, MapPin, Trash2, UserRound } from 'lucide-react';
import { authService } from '../../services/authService';
import { dashboardService } from '../../services/dashboardService';
import { profileUpdated, sessionExpired } from '../../store/authSlice';

const EMPTY_PROFILE = {
  name: '',
  email: '',
  avatarUrl: '',
  targetRole: '',
  education: '',
  experienceLevel: '',
  location: '',
  bio: '',
};
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function getInitials(name) {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

function MyProfile() {
  const outlet = useOutletContext();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [profile, setProfile] = useState(EMPTY_PROFILE);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [removePhoto, setRemovePhoto] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let active = true;
    dashboardService.getProfile()
      .then((response) => {
        if (active) setProfile({ ...EMPTY_PROFILE, ...response.data });
      })
      .catch((requestError) => {
        if (!active) return;
        if (requestError.status === 401) {
          authService.clearSession();
          dispatch(sessionExpired());
          navigate('/login', { replace: true });
          return;
        }
        setError(requestError.message || 'Your profile could not be loaded. Please try again.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [dispatch, navigate, reloadCount]);

  useEffect(() => () => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
  }, [photoPreview]);

  const applyProfile = (user) => {
    const updatedProfile = { ...EMPTY_PROFILE, ...user };
    setProfile(updatedProfile);
    outlet?.setStudent?.(updatedProfile);
    dispatch(profileUpdated(updatedProfile));
    const token = authService.getToken();
    if (token) authService.setSession(token, updatedProfile, authService.isRememberMe());
  };

  const handleChange = (event) => {
    const { name, value } = event.target;
    setProfile((current) => ({ ...current, [name]: value }));
    setMessage('');
  };

  const handlePhotoChange = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (!PHOTO_TYPES.has(file.type)) {
      setError('Choose a JPG, JPEG, PNG, or WEBP image.');
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setError('Profile photos must be 5 MB or smaller.');
      return;
    }

    setError('');
    setMessage('');
    setPhotoFile(file);
    setRemovePhoto(false);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const handleRemovePhoto = () => {
    setPhotoFile(null);
    setPhotoPreview('');
    setRemovePhoto(Boolean(profile.avatarUrl));
    setError('');
    setMessage('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');

    let profileWasSaved = false;
    try {
      const response = await dashboardService.updateProfile({
        name: profile.name,
        targetRole: profile.targetRole,
        education: profile.education,
        experienceLevel: profile.experienceLevel,
        location: profile.location,
        bio: profile.bio,
      });
      applyProfile(response.data);
      profileWasSaved = true;

      let avatarResponse;
      if (photoFile) {
        avatarResponse = await dashboardService.uploadProfileAvatar(photoFile);
      } else if (removePhoto) {
        avatarResponse = await dashboardService.removeProfileAvatar();
      }

      if (avatarResponse) applyProfile(avatarResponse.data);
      setPhotoFile(null);
      setPhotoPreview('');
      setRemovePhoto(false);
      setMessage(avatarResponse?.message || response.message || 'Profile updated successfully.');
    } catch (requestError) {
      if (requestError.status === 401) {
        authService.clearSession();
        dispatch(sessionExpired());
        navigate('/login', { replace: true });
        return;
      }
      const detail = requestError.message || 'Please try again.';
      setError(profileWasSaved
        ? `Your profile details were saved, but the photo could not be updated: ${detail}`
        : detail);
    } finally {
      setSaving(false);
    }
  };

  const avatarSrc = photoPreview || (!removePhoto ? profile.avatarUrl : '');
  const initials = getInitials(profile.name);
  const formDisabled = loading || saving || Boolean(error && !profile.name);

  return (
    <section className="dashboard-panel dashboard-profile-page">
      <div className="dashboard-panel__heading">
        <div><h2>My profile</h2><p>Manage the personal details connected to your account.</p></div>
        <span className="dashboard-demo-chip">Account profile</span>
      </div>

      {error && <p className="dashboard-notice dashboard-notice--error" role="alert">{error}</p>}
      {error && !loading && !profile.name && (
        <button
          type="button"
          className="dashboard-profile-retry"
          onClick={() => {
            setError('');
            setLoading(true);
            setReloadCount((count) => count + 1);
          }}
        >
          Try loading profile again
        </button>
      )}
      {message && <p className="dashboard-profile-message" role="status">{message}</p>}

      <div className="dashboard-profile-card">
        <div className="dashboard-profile-avatar">
          {avatarSrc
            ? <img src={avatarSrc} alt={`${profile.name || 'Profile'} profile`} />
            : <span aria-hidden="true">{initials}</span>}
          <label className="dashboard-profile-avatar__upload" title="Upload profile photo">
            <Camera size={16} aria-hidden="true" />
            <span className="dashboard-visually-hidden">Choose profile photo</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhotoChange}
              disabled={loading || saving}
            />
          </label>
        </div>
        <div className="dashboard-profile-card__identity">
          <h3>{loading ? 'Loading profile…' : profile.name}</h3>
          <p>{profile.email}</p>
          <small>JPG, PNG, or WEBP · maximum 5 MB</small>
        </div>
        {(profile.avatarUrl || photoFile) && (
          <button
            className="dashboard-profile-avatar__remove"
            type="button"
            onClick={handleRemovePhoto}
            disabled={loading || saving}
          >
            <Trash2 size={15} aria-hidden="true" /> Remove photo
          </button>
        )}
      </div>

      <form className="dashboard-profile-form" onSubmit={handleSubmit} aria-busy={loading || saving}>
        <label>
          <span><UserRound size={16} /> Full name</span>
          <input name="name" value={profile.name} onChange={handleChange} maxLength="100" minLength="2" required disabled={formDisabled} />
        </label>
        <label>
          <span><UserRound size={16} /> Email address</span>
          <input value={profile.email} readOnly aria-readonly="true" disabled={loading} />
        </label>
        <label>
          <span><BriefcaseBusiness size={16} /> Target role</span>
          <input name="targetRole" value={profile.targetRole} onChange={handleChange} maxLength="100" disabled={formDisabled} />
        </label>
        <label>
          <span><GraduationCap size={16} /> Education</span>
          <input name="education" value={profile.education} onChange={handleChange} maxLength="160" disabled={formDisabled} />
        </label>
        <label>
          <span><BriefcaseBusiness size={16} /> Experience level</span>
          <select name="experienceLevel" value={profile.experienceLevel} onChange={handleChange} disabled={formDisabled}>
            <option value="">Not specified</option>
            <option value="entry">Entry level</option>
            <option value="mid">Mid level</option>
            <option value="senior">Senior level</option>
          </select>
        </label>
        <label>
          <span><MapPin size={16} /> Location</span>
          <input name="location" value={profile.location} onChange={handleChange} maxLength="120" disabled={formDisabled} />
        </label>
        <label className="dashboard-profile-form__wide">
          <span>About</span>
          <textarea name="bio" value={profile.bio} onChange={handleChange} maxLength="500" rows="4" disabled={formDisabled} />
        </label>
        <div className="dashboard-profile-form__actions">
          <button type="submit" disabled={formDisabled || saving}>
            {saving ? 'Saving…' : 'Save profile'}
          </button>
          {loading && <span role="status">Loading profile…</span>}
        </div>
      </form>
      <p className="dashboard-data-disclaimer">Email, account role, account status, and password are not editable here.</p>
    </section>
  );
}

export default MyProfile;
