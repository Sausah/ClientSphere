import type { Metadata } from 'next';
import React from 'react';
import { Providers } from '@/components/providers';
import './globals.css';

export const metadata: Metadata = {
  title: 'ClientSphere | Enterprise CRM & Agentic Workflow Platform',
  description:
    'Multi-tenant enterprise CRM, sales pipeline, forecasting, automation, and LangGraph AI platform.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
