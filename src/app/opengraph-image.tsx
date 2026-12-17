import { ImageResponse } from "next/og";
import { logoWhiteSvg } from "@/lib/logo-svg";

export const alt = "مطبعتي Matba3ty — اطبع كل حاجة من مكان واحد";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Social card: the owner's white logo centred on the brand navy.
export default function OpenGraphImage() {
  const logo = `data:image/svg+xml;base64,${Buffer.from(logoWhiteSvg).toString("base64")}`;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#172039",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} width={760} height={313} alt="" />
      </div>
    ),
    size,
  );
}
