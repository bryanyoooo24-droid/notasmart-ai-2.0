
import { useEffect, useState } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useNavigate
} from "react-router-dom";

import MamaDashboard from "./pages/MamaDashboard";
import UploadReceipt from "./components/UploadReceipt";
import { supabase } from "./services/supabase";
import "./index.css";

// =================================
// LOGIN PAGE
// =================================

function Login({ session }) {
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleLogin(e) {
    e.preventDefault();

    setError("");
    setLoading(true);

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    // Tunggu profil dan arahkan berdasarkan role
    navigate("/loading");
  }

  if (session) {
    return <Navigate to="/loading" replace />;
  }

  return (
    <div className="login-page">
      <div className="login-card">

        <div className="brand-icon">N</div>

        <h1>NotaSmart AI</h1>

        <p className="subtitle">
          Smart Receipt Management System
        </p>

        <h2>Selamat Datang!</h2>

        <p className="login-description">
          Silakan login untuk melanjutkan.
        </p>

        <form onSubmit={handleLogin}>

          <label>Email</label>

          <input
            type="email"
            placeholder="Masukkan email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <label>Password</label>

          <input
            type="password"
            placeholder="Masukkan password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          {error && (
            <div className="error-message">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
          >
            {loading ? "Memproses..." : "MASUK"}
          </button>

        </form>

        <p className="login-footer">
          NotaSmart AI © 2026
        </p>

      </div>
    </div>
  );
}


// =================================
// LOADING / ROLE CHECK
// =================================

function LoadingPage({ profile, profileLoading }) {
  const navigate = useNavigate();

  useEffect(() => {
    if (profileLoading) return;

    if (profile?.role === "admin") {
      navigate("/mama", { replace: true });
    } else if (profile?.role === "employee") {
      navigate("/karyawan", { replace: true });
    }
  }, [profile, profileLoading, navigate]);

  return (
    <div className="loading-page">
      <div className="spinner"></div>
      <h2>Memeriksa akun...</h2>
      <p>Mohon tunggu sebentar.</p>
    </div>
  );
}


// =================================
// DASHBOARD MAMA
// =================================




// =================================
// DASHBOARD KARYAWAN
// =================================

function EmployeeDashboard({ profile }) {
  const navigate = useNavigate();

  async function logout() {
    await supabase.auth.signOut();
    navigate("/", { replace: true });
  }

  return (
    <div className="dashboard">

      <header className="dashboard-header">
        <div>
          <h1>NotaSmart AI</h1>
          <p>Employee Dashboard</p>
        </div>

        <button className="logout-button" onClick={logout}>
          Logout
        </button>
      </header>

      <main className="dashboard-content">

        <div className="welcome-card">
          <h2>
            Halo, {profile?.full_name || "Karyawan"}!
          </h2>
          <p>
            Silakan masukkan nota untuk diproses.
          </p>
        </div>

        <h2>Menu Karyawan</h2>

        <div className="dashboard-grid">

          <div className="feature-card">
            <span>📷</span>
            <h3>Upload Nota</h3>
            <p>Masukkan foto nota untuk dibaca OCR.</p>
          </div>

          <div className="feature-card">
            <span>✍️</span>
            <h3>Input Manual</h3>
            <p>Masukkan data nota secara manual.</p>
          </div>

          <div className="feature-card">
            <span>📄</span>
            <h3>Nota Saya</h3>
            <p>Melihat nota yang sudah saya masukkan.</p>
          </div>

        </div>
        <UploadReceipt />
      </main>
    </div>
  );
}


// =================================
// PROTECTED ROUTES
// =================================

function RoleRoute({
  session,
  profile,
  profileLoading,
  allowedRole,
  children
}) {
  if (!session) {
    return <Navigate to="/" replace />;
  }

  if (profileLoading) {
    return <LoadingPage
      profile={profile}
      profileLoading={profileLoading}
    />;
  }

  if (!profile) {
    return (
      <div className="loading-page">
        Profil tidak ditemukan. Hubungi Admin.
      </div>
    );
  }

  if (profile.role !== allowedRole) {
    return (
      <Navigate
        to={profile.role === "admin" ? "/mama" : "/karyawan"}
        replace
      />
    );
  }

  return children;
}


// =================================
// MAIN APP
// =================================

function AppContent() {

  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(true);

  // Memeriksa sesi login
  useEffect(() => {
    let mounted = true;

    async function loadSession() {
      const { data } = await supabase.auth.getSession();

      if (mounted) {
        setSession(data.session);
        setAuthLoading(false);
      }
    }

    loadSession();

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange(
      (_event, newSession) => {
        setSession(newSession);
        setAuthLoading(false);
      }
    );

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Mengambil profil pengguna
  useEffect(() => {
    let mounted = true;

    async function loadProfile() {

      if (!session?.user) {
        setProfile(null);
        setProfileLoading(false);
        return;
      }

      setProfileLoading(true);

      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, role")
        .eq("id", session.user.id)
        .single();
      
        if (error) {
        console.error("PROFILE ERROR:", error);
}
      if (mounted) {
        setProfile(error ? null : data);
        setProfileLoading(false);
      }
    }

    if (!authLoading) {
      loadProfile();
    }

    return () => {
      mounted = false;
    };

  }, [session, authLoading]);

  if (authLoading) {
    return (
      <div className="loading-page">
        <div className="spinner"></div>
        <h2>NotaSmart AI</h2>
        <p>Memuat aplikasi...</p>
      </div>
    );
  }

  return (
    <Routes>

      <Route
        path="/"
        element={<Login session={session} />}
      />

      <Route
        path="/loading"
        element={
          session
            ? <LoadingPage
                profile={profile}
                profileLoading={profileLoading}
              />
            : <Navigate to="/" replace />
        }
      />

      <Route
        path="/mama"
        element={
          <RoleRoute
            session={session}
            profile={profile}
            profileLoading={profileLoading}
            allowedRole="admin"
          >
          <MamaDashboard profile={profile} />
          </RoleRoute>
        }
      />

      <Route
        path="/karyawan"
        element={
          <RoleRoute
            session={session}
            profile={profile}
            profileLoading={profileLoading}
            allowedRole="employee"
          >
            <EmployeeDashboard profile={profile} />
          </RoleRoute>
        }
      />

      <Route
        path="*"
        element={<Navigate to="/" replace />}
      />

    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppContent />
    </BrowserRouter>
  );
}
