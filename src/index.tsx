import "./lib/embed";
import { render } from "solid-js/web";
import { App } from "./App";
import { watchErrors } from "./lib/store";
import "./styles/index.css";

watchErrors();
render(() => <App />, document.getElementById("root")!);
