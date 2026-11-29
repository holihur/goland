import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { pluginIcon } from "./plugin-icons";

describe("pluginIcon", () => {
  it("renders known and fallback icons", () => {
    const { container, rerender } = render(pluginIcon("database", "h-4 w-4"));
    expect(container.querySelector("svg")).toHaveClass("h-4", "w-4");
    rerender(pluginIcon("unknown-icon"));
    expect(container.querySelector("svg")).toBeInTheDocument();
    rerender(pluginIcon(undefined));
    expect(container.querySelector("svg")).toBeInTheDocument();
  });
});
