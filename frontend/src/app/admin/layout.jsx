import './admin.css';
import AdminProviders from '../../components/AdminProviders';

export const metadata = { title: 'Cellivo | Admin dashboard' };

export default function AdminLayout({ children }) {
  return <AdminProviders>{children}</AdminProviders>;
}