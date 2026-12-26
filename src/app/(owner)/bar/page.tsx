import type { Metadata } from "next";
import { DepartmentPage } from "@/components/department-page";

export const metadata: Metadata = { title: "Bar" };

export default async function BarPage(props: PageProps<"/bar">) {
  return <DepartmentPage dept={1} searchParams={(await props.searchParams) as Record<string, string | undefined>} />;
}
