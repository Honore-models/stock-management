import type { Metadata } from "next";
import { DepartmentPage } from "@/components/department-page";

export const metadata: Metadata = { title: "Butchery" };

export default async function ButcheryPage(props: PageProps<"/butchery">) {
  return <DepartmentPage dept={2} searchParams={(await props.searchParams) as Record<string, string | undefined>} />;
}
