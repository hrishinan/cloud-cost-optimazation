import type { Provider } from "./types";

// To add a provider later, add its connect form/handlers and set `available: true`.
export const PROVIDERS: { id: Provider; name: string; logo: string; available: boolean }[] = [
  { id: "AWS", name: "Amazon Web Services", logo: "AWS", available: true },
  { id: "GCP", name: "Google Cloud Platform", logo: "GCP", available: true },
  { id: "Azure", name: "Microsoft Azure", logo: "AZ", available: false },
];

export function isAvailable(id: Provider | null) {
  return PROVIDERS.some((item) => item.id === id && item.available);
}
