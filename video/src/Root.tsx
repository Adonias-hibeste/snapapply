import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import { Composition } from "remotion";
import { TOTAL, Video } from "./Video";
import { FPS, H, W } from "./theme";

export function Root() {
  return <Composition id="ApplyvueDemo" component={Video} durationInFrames={TOTAL} fps={FPS} width={W} height={H} />;
}
