import { describe, expect, test } from "bun:test"
import { miniMaxCodingPlanProvider, miniMaxProvider } from "./provider"

describe("MiniMax providers", () => {
  test("registers standard API and Coding Plan as separate providers", () => {
    expect(miniMaxProvider.id).toBe("minimax")
    expect(miniMaxProvider.name).toBe("MiniMax (minimax.io)")
    expect(miniMaxCodingPlanProvider.id).toBe("minimax-coding-plan")
    expect(miniMaxCodingPlanProvider.name).toBe("MiniMax Coding Plan (minimax.io)")
  })

  test("offers M78 early access without changing the default model", async () => {
    const catalog = await miniMaxProvider.listModels("early-access-profile", false)
    const model = catalog.models.find((model) => model.id === "MiniMax-M78")

    expect(model).toMatchObject({
      name: "MiniMax M78 (Early Access)",
      inputModalities: ["text"],
      thinking: { options: ["low", "medium", "high", "xhigh", "max"], default: "max" },
    })
    expect(model?.contextWindow).toBeUndefined()
    expect(await miniMaxProvider.defaultModel("early-access-profile")).toBe("MiniMax-M3")
    expect(await miniMaxCodingPlanProvider.defaultModel("plan-profile")).toBe("MiniMax-M3")
  })

  test("shares the minimax.io model catalog", async () => {
    const standard = await miniMaxProvider.listModels("standard-profile", false)
    const codingPlan = await miniMaxCodingPlanProvider.listModels("plan-profile", false)

    expect(codingPlan).toEqual(standard)
    expect(standard.source).toBe("bundled")
    expect(standard.models.find((model) => model.id === "MiniMax-M3")).toMatchObject({
      contextWindow: 1_000_000,
      inputModalities: ["text", "image"],
      thinking: { options: ["none", "high"], default: "high" },
    })
    const m27 = standard.models.find((model) => model.id === "MiniMax-M2.7")
    expect(m27).toMatchObject({ contextWindow: 204_800, inputModalities: ["text"] })
    expect(m27?.thinking).toBeUndefined()
  })
})
