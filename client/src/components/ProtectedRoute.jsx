import { Navigate } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';

export default function ProtectedRoute({ roles, children }) {
  const { user, authLoading } = useAuth();

  if (authLoading) {
    return (
      <div className="card loading-card" role="status">
        Verifying your session…
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }

  return children;
}
