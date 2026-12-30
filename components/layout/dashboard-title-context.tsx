"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

type TitleContextValue = {
  overrideTitle: string | null;
  setOverrideTitle: (title: string | null) => void;
};

const DashboardTitleContext = createContext<TitleContextValue>({
  overrideTitle: null,
  setOverrideTitle: () => {},
});

const ROUTE_TITLES: ReadonlyArray<readonly [string, string]> = [
  ["/admin/operations", "Live Operations"],
  ["/admin/live-board", "Live Board"],
  ["/admin/users", "System Users"],
  ["/admin/roles", "Roles & Permissions"],
  ["/admin/logs", "Activity Logs"],
  ["/admin/settings", "Settings"],
  ["/admin", "Dashboard"],
  ["/announcements", "Announcements"],
  ["/chat", "Chat"],
  ["/interviews/schedule", "Schedule Slots"],
  ["/interviews/exam", "Exam Kiosk"],
  ["/interviews", "Interviews"],
  ["/quizzes", "Question Bank"],
  ["/courses", "Courses"],
  ["/classroom", "Classrooms"],
  ["/grades", "Final Grades"],
  ["/students/monitor", "Student Directory"],
  ["/reports", "Reports Hub"],
  ["/data-manager", "Data Manager"],
  ["/db-sync", "DB Sync"],
  ["/notifications", "Notifications"],
  ["/guide", "System Guide"],
  ["/profile", "My Profile"],
  ["/instructor", "Overview"],
  ["/coordinator", "Coordinator Dashboard"],
];

export function fallbackTitleForPath(pathname: string): string {
  for (const [prefix, label] of ROUTE_TITLES) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return label;
  }
  return "ITI Course Manager";
}

export function DashboardTitleProvider({ children }: { children: ReactNode }) {
  const [overrideTitle, setOverrideTitle] = useState<string | null>(null);
  return (
    <DashboardTitleContext.Provider value={{ overrideTitle, setOverrideTitle }}>
      {children}
    </DashboardTitleContext.Provider>
  );
}

export function DashboardTitleSync({ title }: { title: string }) {
  const { setOverrideTitle } = useContext(DashboardTitleContext);
  useEffect(() => {
    setOverrideTitle(title);
    return () => {
      setOverrideTitle(null);
    };
  }, [title, setOverrideTitle]);
  return null;
}

export function useDashboardTitle(pathname: string): string {
  const { overrideTitle } = useContext(DashboardTitleContext);
  return overrideTitle || fallbackTitleForPath(pathname);
}
