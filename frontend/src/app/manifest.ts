import type { MetadataRoute } from "next";
import { appManifest } from "@/lib/appManifest";

export default function manifest(): MetadataRoute.Manifest {
  return appManifest;
}
