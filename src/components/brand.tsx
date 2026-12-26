import { Beef, Wine } from "lucide-react";
import { cn } from "@/lib/utils";

export function BrandMark({ inverted = false, name = "Bar & Butchery" }: { inverted?: boolean; name?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className={cn("flex items-center rounded-xl p-2", inverted ? "bg-white/10" : "bg-primary-700")}>
        <Wine className="size-5 text-bar-500" />
        <Beef className={cn("-ml-1 size-5", inverted ? "text-butchery-100" : "text-butchery-100")} />
      </div>
      <span className={cn("text-lg font-bold tracking-tight", inverted ? "text-white" : "text-primary-900")}>{name}</span>
    </div>
  );
}
