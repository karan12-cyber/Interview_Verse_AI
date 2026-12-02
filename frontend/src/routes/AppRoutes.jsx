import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import LandingPage from '../pages/public/LandingPage';

const Dashboard = lazy(() => import('../pages/student/Dashboard'));
const InterviewHistory = lazy(() => import('../pages/student/InterviewHistory'));
const Analytics = lazy(() => import('../pages/student/Analytics'));
const ResumeAnalyzer = lazy(() => import('../pages/student/ResumeAnalyzer'));
const MyProfile = lazy(() => import('../pages/student/MyProfile'));
const Settings = lazy(() => import('../pages/student/Settings'));
const AIInterview = lazy(() => import('../pages/interview/AIInterview'));
const LoginPage = lazy(() => import('../pages/auth/LoginPage'));
const RegisterPage = lazy(() => import('../pages/auth/RegisterPage'));
const ForgotPasswordPage = lazy(() => import('../pages/auth/ForgotPasswordPage'));
const StudentLayout = lazy(() => import('../layouts/StudentLayout'));
const ModulePlaceholder = lazy(() => import('../components/dashboard/ModulePlaceholder'));

function AppRoutes() {
  return (
    <Suspense fallback={null}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/dashboard" element={<StudentLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="interview" element={<AIInterview />} />
          <Route path="interviews" element={<ModulePlaceholder title="AI Interviews" description="Role-based interview practice will be available when the interview module is connected." />} />
          <Route path="resume" element={<ResumeAnalyzer />} />
          <Route path="coding" element={<ModulePlaceholder title="Coding Practice" description="Coding challenges will be available when the coding module is connected." />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="history" element={<InterviewHistory />} />
          <Route path="profile" element={<MyProfile />} />
          <Route path="settings" element={<Settings />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

export default AppRoutes;
