import '../admin/admin.css';
import AdminProviders from '../../components/AdminProviders';

export const metadata = { title: 'Cellivo | Barcode generator' };

export default function BarcodeLayout({ children }) {
  return <AdminProviders>{children}</AdminProviders>;
}
