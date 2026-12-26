import "@fontsource-variable/fraunces/wght.css";
import "@fontsource-variable/fraunces/wght-italic.css";
import "@fontsource-variable/plus-jakarta-sans";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import "./checkout.css";
import "./planner.css";
import "./finder.css";
export const metadata = {
  title: "Twiggy Genie | Food ordering",
  description: "Find restaurants and order food from a conversation.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
