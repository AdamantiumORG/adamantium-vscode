// Spellings verified in the CLI parser, typed checker and bundled stdlib.
export const keywords = 'and assert break ch changeable class continue define else enum exit for fun if implements in loop match mod not offset oofset or pack panic print priv pub return static stc trait try until use var variable warn while'.split(' ');
export const types = 'int i8 i16 i32 i64 u u8 u16 u32 u64 float f32 f64 f128 string bool None List Optional Task Channel Actor'.split(' ');
export const modules = 'std/io std/math std/lists std/collections std/random std/stats std/async'.split(' ');
export const builtins: Record<string, string> = {
    'print.newline': 'print.newline(value); — Write a value followed by a newline.',
    'print.sameline': 'print.sameline(value); — Write a value without a newline.',
    input: 'input() or input(prompt:string) — Read a line from standard input; returns string.',
    assert: 'assert(condition); — Fail when the condition is false.',
    panic: 'panic(message); — Raise a recoverable runtime error.',
    warn: 'warn(message); — Emit a runtime warning.',
    exit: 'exit(code); — Exit with a u8 status code.'
};
export const documentation: Record<string, string> = {
    ...builtins, fun: 'fun name(parameter:Type) result:Type { result = value; } — Declare a function with a named result.',
    var: 'var name = value; — Declare a changeable variable.', variable: 'Alias for var.',
    pack: 'pack path/to/module; — Load a module relative to code/.',
    use: 'use module:[first,second]; — Import public symbols from a loaded module.',
    mod: 'mod PackageName; — Load an installed WASM package.',
    define: 'define Name = Type; — Declare a type alias.',
    List: 'List[value, ...] or List[Type] in type position. Homogeneous values with copy semantics.',
    Optional: 'Optional[Type] — A value of Type or None.',
    None: 'Absent value and the no-result type.',
    int: 'Signed 32-bit integer alias (i32).', u: 'Unsigned 32-bit integer alias (u32).',
    float: '64-bit floating-point alias (f64).', bool: 'true or false.',
    string: 'Immutable UTF-8 string. length and indexing count Unicode scalar values.',
    static: 'Declare an immutable binding (alias: stc).',
    try: 'try { statements } — Capture a recoverable runtime error.',
    for: 'for item in start..end { } — Iterate a range excluding the end, or a collection.',
    until: 'until condition { } — Repeat until the condition is true.',
    class: 'class Name(pub field:Type) { } — Declare a value class.',
    trait: 'trait Name { fun method() result:Type; } — Declare method requirements.',
    enum: 'enum Name { first, second } — Declare named variants.',
};
Object.assign(documentation, {
    and: 'Logical conjunction; evaluates the right operand only when the left is true.',
    or: 'Logical disjunction; evaluates the right operand only when the left is false.',
    not: 'Logical negation (also spelled !).',
    break: 'Leave the nearest enclosing loop.',
    continue: 'Continue with the next iteration of the nearest loop.',
    changeable: 'Explicitly mark a variable as changeable (alias: ch).',
    else: 'Alternative branch after an if condition.',
    if: 'if condition { statements } — Execute a conditional branch.',
    implements: 'class Name(...) implements Trait — Validate required trait methods.',
    in: 'Separate the iteration binding from a range or collection in a for loop.',
    loop: 'loop { statements } — Repeat until break or another control transfer.',
    match: 'match value { Enum.variant => { statements } } — Dispatch on enum variants.',
    offset: 'Typed offset access. Offset lifetime and ownership are compiler checked.',
    oofset: 'Compatibility spelling of offset.',
    print: 'Console output namespace: print.newline(value) or print.sameline(value).',
    priv: 'Mark a declaration or class field private.',
    pub: 'Export a declaration or make a class field or method public.',
    return: 'return value; — Return from the current function.',
    while: 'while condition { statements } — Repeat while the condition is true.',
    ch: 'Alias for changeable.',
    stc: 'Alias for static.',
    Task: 'Task[Type] — Experimental asynchronous task handle; requires std/async.',
    Channel: 'Channel[Type] — Experimental typed channel; requires std/async.',
    Actor: 'Actor[Type] — Experimental isolated actor handle; requires std/async.'
});
for (const type of types) {
    const numeric = /^([iuf])(\d+)$/.exec(type);
    if (numeric) documentation[type] = `${numeric[2]}-bit ${numeric[1] === 'i' ? 'signed integer' : numeric[1] === 'u' ? 'unsigned integer' : 'floating-point'} type.`;
}
