import type { FeatureContext } from '../feature'

// a method on every pattern, for as long as the feature is there
export function defineMethod<Name extends keyof Pattern>(
  rt: FeatureContext,
  name: Name,
  fn: (this: Pattern, arg?: unknown) => Pattern,
) {
  const before = Object.getOwnPropertyDescriptor(Pattern.prototype, name)
  Object.assign(Pattern.prototype, { [name]: fn })
  rt.onCleanup(() =>
    before ? Object.defineProperty(Pattern.prototype, name, before) : Reflect.deleteProperty(Pattern.prototype, name),
  )
}
