import '../admin/admin.css';
import AdminProviders from '../../components/AdminProviders';

export const metadata = { title: 'Cellivo | Employee portal' };

export default function EmployeeLayout({ children }) {
  return <AdminProviders>{children}</AdminProviders>;
}
