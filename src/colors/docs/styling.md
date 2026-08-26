# Styling and structured text

Style builders are immutable and interned. Repeated access to the same chain returns the same builder, reducing allocations in hot paths.

```js
const critical = Colors.bold.underline.red;
critical === Colors.bold.underline.red; // true
const renderCritical = critical.compile({ forceLevel: 3 });
```

Dynamic colors accept named colors, hex, RGB/HSL syntax, arrays, and normalized color objects. `Colors.compose()` merges builders and declarative style definitions.

For nested or untrusted content, use `StyledText`. The final renderer applies escaping and terminal policy once, avoiding unsafe ANSI-string nesting.
