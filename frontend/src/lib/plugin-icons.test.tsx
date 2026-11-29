import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { pluginIcon } from "./plugin-icons";

describe("pluginIcon", () => {
  it("renders distinct database icons", () => {
    const rendered = ["database", "layers", "leaf", "table"].map((name) => {
      const { container, unmount } = render(pluginIcon(name));
      const markup = container.innerHTML;
      unmount();
      return markup;
    });
    expect(new Set(rendered).size).toBe(rendered.length);
  });

  it("renders known and fallback icons", () => {
    const { container, rerender } = render(pluginIcon("database", "h-4 w-4"));
    expect(container.querySelector("svg")).toHaveClass("h-4", "w-4");
    rerender(pluginIcon("unknown-icon"));
    expect(container.querySelector("svg")).toBeInTheDocument();
    rerender(pluginIcon(undefined));
    expect(container.querySelector("svg")).toBeInTheDocument();
  });
});
