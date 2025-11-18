import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import FishingZoneMap from './components/FishingZoneMap';
import LoginForm from './components/LoginForm';
import RegisterForm from './components/RegisterForm';
import NavBar from "./components/NavBar";
import './App.css';
import ReportForm from './components/ReportForm';
import AdminReports from './components/AdminReports';
import Marketplace from './components/Marketplace';
import FinanceSvc from './components/FinanceSvc';


function App() {
  const [activeTab, setActiveTab] = useState('fishing');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [userRole, setUserRole] = useState(null);

  // Check auth status and token payload whenever authentication changes
  useEffect(() => {
    const token = localStorage.getItem('accessToken');
    setIsAuthenticated(!!token);
    if (token) {
      try {
        const parts = token.split('.');
        if (parts.length > 1) {
          // base64url -> base64
          let payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
          // add padding if missing
          const pad = payload.length % 4;
          if (pad) payload += '='.repeat(4 - pad);

          // atob gives a binary string; convert to bytes and decode UTF-8 safely
          const binary = atob(payload);
          const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
          const decoder = new TextDecoder('utf-8');
          const json = decoder.decode(bytes);
          const data = JSON.parse(json);
          setUserRole(data.user_role || null);
        }
      } catch (e) {
        setUserRole(null);
      }
    } else {
      // no token -> clear role
      setUserRole(null);
    }
  }, [isAuthenticated]);

  // Listen for custom event from the map
  useEffect(() => {
    const handleNavigation = () => {
      setActiveTab('report');
    };
    window.addEventListener('navigateToReport', handleNavigation);
    return () => window.removeEventListener('navigateToReport', handleNavigation);
  }, []);

  const handleLogin = () => {
    setIsAuthenticated(true);
  };

  const handleLogout = () => {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    setIsAuthenticated(false);
    setUserRole(null);
  };

  const renderTabContent = () => {
    switch(activeTab) {
      case 'fishing':
        return <FishingZoneMap />;
      case 'report':
        return userRole === 'admin' ? <AdminReports /> : <ReportForm />
        // return <div>Illegal Fishing Reporter (Coming Soon)</div>;
      case 'market':
        return <Marketplace/>;
      case 'finance':
        return <FinanceSvc/>;
      case 'profile':
        return (
          <div>
            <button onClick={handleLogout}>Logout</button>
            <div>User Profile (Coming Soon)</div>
          </div>
        );
      default:
        return <FishingZoneMap />;
    }
  };

  const renderAppContent = () => (
    <div className="app-container">
      <main className="app-content">
        {renderTabContent()}
      </main>
      <NavBar activeTab={activeTab} setActiveTab={setActiveTab} />
    </div>
  );

  return (
    <Router>
      <Routes>
        <Route path="/login" element={
          !isAuthenticated ?
            <LoginForm onLogin={handleLogin} /> :
            <Navigate to="/" />
        }/>
        <Route path="/register" element={
          !isAuthenticated ?
            <RegisterForm onRegister={handleLogin} /> :
            <Navigate to="/" />
        }/>
        <Route path="/" element={
          isAuthenticated ?
            renderAppContent() :
            <Navigate to="/login" />
        }/>
      </Routes>
    </Router>
  );
}

export default App;