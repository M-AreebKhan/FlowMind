import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AppShell } from "@/components/AppShell";
import { TasksProvider } from "@/components/TasksProvider";
import { DEFAULT_THEME, THEME_INIT_SCRIPT } from "@/lib/theme-config";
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
  title: "FlowMind · Smart Study Planner",
  description:
    "Add your study topics, link their prerequisites and get the best order to study them in, planned with graph algorithms.",
};

// Every page is wrapped in:
//   TasksProvider -> shared task data + "New task" dialog + notifications
//   AppShell      -> sidebar / phone top bar
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme={DEFAULT_THEME}
      suppressHydrationWarning // the theme script below may change data-theme before React starts
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        {/* Apply the saved theme before the first paint (no flash of the wrong colours). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full font-sans text-fg-soft">
        <TasksProvider>
          <AppShell>{children}</AppShell>
        </TasksProvider>
      </body>
    </html>
  );
}
