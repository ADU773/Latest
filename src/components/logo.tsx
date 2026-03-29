"use client"

import { FileVideo } from "lucide-react";

export function Logo() {
  return (
    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
      <FileVideo className="h-6 w-6" />
    </div>
  )
}
