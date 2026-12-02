import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { BriefcaseBusiness, GraduationCap, MapPin, UserRound } from 'lucide-react';
import { dashboardService } from '../../services/dashboardService';

const EMPTY_PROFILE = {
  name: '',
  email: '',
  targetRole: '',
  education: '',
  experienceLevel: '',
  location: '',
  bio: '',
};

function MyProfile() {
  const outlet = useOutletContext();
  const [profile, setProfile] = useState(EMPTY_PROFILE);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    dashboardService.getProfile()
      .then((response) => { if (active) setProfile({ ...EMPTY_PROFILE, ...response.data }); })
      .catch((requestError) => { if (active) setError(requestError.message || 'Profile could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setProfile((current) => ({ ...current, [name]: value }));
    setMessage('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const response = await dashboardService.updateProfile({
        name: profile.name,
        targetRole: profile.targetRole,
        education: profile.education,
        experienceLevel: profile.experienceLevel,
        location: profile.location,
        bio: profile.bio,
      });
      setProfile({ ...EMPTY_PROFILE, ...response.data });
      outlet?.setStudent?.(response.data);
      setMessage(response.message || 'Profile updated.');
    } catch (requestError) {
      setError(requestError.message || 'Profile could not be updated.');
    } finally {
      setSaving(false);
    }
  };

  const initials = profile.name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'ST';

  return (
    <section className="dashboard-panel dashboard-profile-page">
      <div className="dashboard-panel__heading">
        <div><h2>My profile</h2><p>Update the student details connected to your account.</p></div>
        <span className="dashboard-demo-chip">Account profile</span>
      </div>

      {error && <p className="dashboard-notice dashboard-notice--error" role="alert">{error}</p>}
      {message && <p className="dashboard-profile-message" role="status">{message}</p>}

      <div className="dashboard-profile-card">
        <span className="dashboard-profile-card__avatar">{initials}</span>
        <div><h3>{profile.name || 'Student'}</h3><p>{profile.email || 'Account email'}</p></div>
      </div>

      <form className="dashboard-profile-form" onSubmit={handleSubmit} aria-busy={loading || saving}>
        <label>
          <span><UserRound size={16} /> Name</span>
          <input name="name" value={profile.name} onChange={handleChange} maxLength="100" required disabled={loading || saving || Boolean(error)} />
        </label>
        <label>
          <span><UserRound size={16} /> Email</span>
          <input value={profile.email} readOnly aria-readonly="true" disabled={loading} />
        </label>
        <label>
          <span><BriefcaseBusiness size={16} /> Target role</span>
          <input name="targetRole" value={profile.targetRole} onChange={handleChange} maxLength="100" disabled={loading || saving || Boolean(error)} />
        </label>
        <label>
          <span><GraduationCap size={16} /> Education</span>
          <input name="education" value={profile.education} onChange={handleChange} maxLength="160" disabled={loading || saving || Boolean(error)} />
        </label>
        <label>
          <span><BriefcaseBusiness size={16} /> Experience level</span>
          <select name="experienceLevel" value={profile.experienceLevel} onChange={handleChange} disabled={loading || saving || Boolean(error)}>
            <option value="">Not specified</option>
            <option value="entry">Entry level</option>
            <option value="mid">Mid level</option>
            <option value="senior">Senior level</option>
          </select>
        </label>
        <label>
          <span><MapPin size={16} /> Location</span>
          <input name="location" value={profile.location} onChange={handleChange} maxLength="120" disabled={loading || saving || Boolean(error)} />
        </label>
        <label className="dashboard-profile-form__wide">
          <span>About</span>
          <textarea name="bio" value={profile.bio} onChange={handleChange} maxLength="500" rows="4" disabled={loading || saving || Boolean(error)} />
        </label>
        <div className="dashboard-profile-form__actions">
          <button type="submit" disabled={loading || saving || Boolean(error)}>{saving ? 'Saving…' : 'Save profile'}</button>
          {loading && <span role="status">Loading profile…</span>}
        </div>
      </form>
      <p className="dashboard-data-disclaimer">Email, account role, account status, and password are not editable here.</p>
    </section>
  );
}

export default MyProfile;
