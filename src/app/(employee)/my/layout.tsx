import { requireEmployee } from "@/lib/auth";
import { EmployeeShell } from "@/components/employee/employee-shell";

export default async function EmployeeLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireEmployee();
  return <EmployeeShell name={profile.full_name} dept={profile.department_id}>{children}</EmployeeShell>;
}
