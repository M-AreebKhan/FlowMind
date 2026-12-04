import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AppShell } from "@/components/AppShell";
import { TasksProvider } from "@/components/TasksProvider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "FlowMind · Smart Workflow Optimizer",
  description:
    "Create tasks, connect their dependencies and generate the best execution order with graph algorithms.",
};

// Every page is wrapped in:
//   TasksProvider -> shared task data + "New task" dialog + notifications
//   AppShell      -> sidebar / phone top bar
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full font-sans text-slate-300">
        <TasksProvider>
          <AppShell>{children}</AppShell>
        </TasksProvider>
      </body>
    </html>
  );
}
