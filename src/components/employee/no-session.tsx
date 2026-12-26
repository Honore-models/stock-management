import { Card, CardContent } from "@/components/ui/card";

export function NoSession() {
  return (
    <Card>
      <CardContent className="py-10 text-center sm:py-10">
        <p className="text-lg font-semibold text-primary-900">No open session</p>
        <p className="mt-1 text-sm text-muted">The owner has not assigned stock to you yet. Check back later.</p>
      </CardContent>
    </Card>
  );
}

export function StepHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-4">
      <h1 className="text-xl font-bold text-primary-900">{title}</h1>
      {children ? <p className="mt-1 text-sm text-muted">{children}</p> : null}
    </div>
  );
}
