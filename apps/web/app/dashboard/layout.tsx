'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  const navigation = [
    { name: 'Dashboard', href: '/dashboard' },
    { name: 'Sales Leads', href: '/dashboard/sales-leads' },
    { name: 'Projects', href: '/dashboard/projects' },
    { name: 'Estimation', href: '/dashboard/estimation' },
    { name: 'Users', href: '/dashboard/users' },
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white shadow" role="navigation">
        <div className="mx-auto max-w-7xl px-4">
          <div className="flex h-16 justify-between">
            <div className="flex items-center">
              <h1 className="text-xl font-bold">OLGulve Manager</h1>
              <div className="ml-10 flex space-x-4">
                {navigation.map((item) => (
                  <Link
                    key={item.name}
                    href={item.href}
                    className={pathname === item.href ? 'text-blue-600 font-medium' : 'text-gray-600 hover:text-gray-900'}
                  >
                    {item.name}
                  </Link>
                ))}
              </div>
            </div>
            <button className="text-gray-600" data-testid="sign-out">Sign Out</button>
          </div>
        </div>
      </nav>
      <main role="main" className="py-10">
        <div className="mx-auto max-w-7xl px-4">
          {children}
        </div>
      </main>
    </div>
  );
}