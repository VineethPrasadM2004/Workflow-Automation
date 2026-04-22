import next from "eslint-config-next"

const config = [
  ...next,
  {
    rules: {
      // These React Compiler rules are currently too noisy for this codebase.
      // We can re-enable them after incremental refactors.
      "react-hooks/preserve-manual-memoization": "off",
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/refs": "off",
    },
  },
]

export default config

