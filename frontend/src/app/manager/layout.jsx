import '../admin/admin.css';
import AdminProviders from '../../components/AdminProviders';

export const metadata = { title: 'Cellivo | Manager dashboard' };

export default function ManagerLayout({ children }) {
  return <AdminProviders>{children}</AdminProviders>;
}
