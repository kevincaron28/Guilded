import { registerRootComponent } from "expo";
import App from "./App";
import { registerRaidWidget } from "./src/widget/register";

registerRootComponent(App);
// Android's home-screen "Next raid" widget (no-op elsewhere).
registerRaidWidget();
