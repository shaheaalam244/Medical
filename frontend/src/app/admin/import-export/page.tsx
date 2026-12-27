import { redirect } from 'next/navigation';

export default function LegacyImportExportRedirectPage() {
  redirect('/admin/medicines/bulk-upload');
}
