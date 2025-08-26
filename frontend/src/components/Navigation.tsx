import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Sparkles, Menu, X, User, LogOut } from 'lucide-react';
import { authUtils } from '../utils/auth';

const Navigation: React.FC = () => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [user, setUser] = useState<any>(null);
  const location = useLocation();

  useEffect(() => {
    const checkAuth = () => {
      const authenticated = authUtils.isAuthenticated();
      setIsAuthenticated(authenticated);
      if (authenticated) {
        setUser(authUtils.getUserFromToken());
      }
    };

    checkAuth();
    // Listen for storage changes to update auth state
    window.addEventListener('storage', checkAuth);
    return () => window.removeEventListener('storage', checkAuth);
  }, []);

  const isActive = (path: string) => {
    return location.pathname === path;
  };

  return (
    <nav className="bg-white/80 backdrop-blur-md border-b border-gray-200 sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          <Link to="/" className="flex items-center space-x-2">
            <Sparkles className="h-8 w-8 text-primary-600" />
            <span className="text-xl font-bold text-gray-900">ContentCraft AI</span>
          </Link>
          
          {/* Desktop Navigation */}
          <div className="hidden md:flex items-center space-x-8">
            <Link 
              to="/" 
              className={`transition-colors ${
                isActive('/') 
                  ? 'text-primary-600 font-medium' 
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Home
            </Link>
            <Link 
              to="/generate" 
              className={`transition-colors ${
                isActive('/generate') 
                  ? 'text-primary-600 font-medium' 
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Generate
            </Link>
            <a href="#features" className="text-gray-600 hover:text-gray-900 transition-colors">Features</a>
            <Link 
              to="/pricing" 
              className={`transition-colors ${
                isActive('/pricing') 
                  ? 'text-primary-600 font-medium' 
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Pricing
            </Link>
            
            {isAuthenticated ? (
              <div className="flex items-center space-x-4">
                <Link 
                  to="/subscription" 
                  className={`transition-colors ${
                    isActive('/subscription') 
                      ? 'text-primary-600 font-medium' 
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  Subscription
                </Link>
                <div className="flex items-center space-x-2 text-gray-700">
                  <User className="h-4 w-4" />
                  <span className="text-sm">{user?.email}</span>
                </div>
                <button 
                  onClick={authUtils.logout}
                  className="flex items-center space-x-1 text-gray-600 hover:text-gray-900 transition-colors"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Logout</span>
                </button>
              </div>
            ) : (
              <>
                <Link to="/auth" className="btn btn-outline px-4 py-2">
                  Sign In
                </Link>
                <Link to="/auth" className="btn btn-primary px-4 py-2">
                  Get Started
                </Link>
              </>
            )}
          </div>

          {/* Mobile menu button */}
          <div className="md:hidden">
            <button
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="text-gray-600 hover:text-gray-900"
            >
              {isMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation */}
        {isMenuOpen && (
          <div className="md:hidden py-4 border-t border-gray-200">
            <div className="flex flex-col space-y-4">
              <Link 
                to="/" 
                className={`transition-colors ${
                  isActive('/') 
                    ? 'text-primary-600 font-medium' 
                    : 'text-gray-600 hover:text-gray-900'
                }`}
                onClick={() => setIsMenuOpen(false)}
              >
                Home
              </Link>
              <Link 
                to="/generate" 
                className={`transition-colors ${
                  isActive('/generate') 
                    ? 'text-primary-600 font-medium' 
                    : 'text-gray-600 hover:text-gray-900'
                }`}
                onClick={() => setIsMenuOpen(false)}
              >
                Generate
              </Link>
              <a href="#features" className="text-gray-600 hover:text-gray-900 transition-colors">Features</a>
              <Link 
                to="/pricing" 
                className={`transition-colors ${
                  isActive('/pricing') 
                    ? 'text-primary-600 font-medium' 
                    : 'text-gray-600 hover:text-gray-900'
                }`}
                onClick={() => setIsMenuOpen(false)}
              >
                Pricing
              </Link>
              
              <div className="flex flex-col space-y-2 pt-4">
                {isAuthenticated ? (
                  <>
                    <Link 
                      to="/subscription" 
                      className={`transition-colors ${
                        isActive('/subscription') 
                          ? 'text-primary-600 font-medium' 
                          : 'text-gray-600 hover:text-gray-900'
                      }`}
                      onClick={() => setIsMenuOpen(false)}
                    >
                      Subscription
                    </Link>
                    <div className="flex items-center space-x-2 text-gray-700 py-2">
                      <User className="h-4 w-4" />
                      <span className="text-sm">{user?.email}</span>
                    </div>
                    <button 
                      onClick={() => {
                        authUtils.logout();
                        setIsMenuOpen(false);
                      }}
                      className="flex items-center justify-center space-x-1 btn btn-outline px-4 py-2"
                    >
                      <LogOut className="h-4 w-4" />
                      <span>Logout</span>
                    </button>
                  </>
                ) : (
                  <>
                    <Link to="/auth" className="btn btn-outline px-4 py-2" onClick={() => setIsMenuOpen(false)}>
                      Sign In
                    </Link>
                    <Link to="/auth" className="btn btn-primary px-4 py-2" onClick={() => setIsMenuOpen(false)}>
                      Get Started
                    </Link>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </nav>
  );
};

export default Navigation;