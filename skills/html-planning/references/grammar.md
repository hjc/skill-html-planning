# planr grammars

Every structured argument `planr` parses, in EBNF. `SKILL.md` gives a one-line form for each and points here for the full grammar.

Notation (ISO 14977 style): `=` defines a rule, `,` concatenates, `|` separates alternatives, `[ … ]` is optional, `{ … }` repeats zero or more times, `"…"` is a terminal, `? … ?` is a plain-language set, `(* … *)` is a comment, and `;` ends a rule.

Each grammar is self-contained: it uses only its own rules and the common elements below. A rule name is defined once in the whole file, so no grammar shadows another's.

## Common elements

Shared by every grammar in this file.

```ebnf
digit          = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" ;
letter         = ? "A" to "Z" or "a" to "z" ? ;
ordinal        = digit , { digit } ;      (* 1-based *)
name           = ? letters, digits, "_" and "-" ? ;
section-id     = ? a section's id attribute ? ;
attribute-name = ? an attribute name the addressed tag accepts ? ;
field          = ? a field the schema declares, or "blocked" when a field declares "blocks" ? ;
```

A field's name, a ranking's name and an enum value are all checked when the schema loads, so each one fits the grammars here: a name matches `^[a-z][a-z0-9-]*$`, and an enum value has no comma, line break, tab or leading or trailing space.

`field` never includes `path`: `path` is the document's own path, a built-in column that `--fields` accepts and that no condition or sort key can name.

### Addresses

The one grammar for every address argument: the positional `<address>`, `--parent`, `--after`, `--before`, `--in`, and a dotted `new --set` key. `address` is a common element, so the grammars below use it directly.

```ebnf
address       = "header" | section-id , { "." , address-child } ;
address-child = section-id | ordinal ;   (* an ordinal counts that node's child sections *)
```

- `header` takes no children.
- The first segment is an id, never an ordinal. It resolves at **any depth**, because ids are unique document-wide; a document where two sections share the id is refused, naming each one's full path.
- A later segment that is all digits is an ordinal; anything else is a child's id.
- The full path is what `list` and `tasks` print.

## Set assignments

The positional arguments of `set`.

```ebnf
assignment       = address , "." , attribute-name , "=" , assignment-value ;
assignment-value = ? any text without a literal double quote ? ;
```

The **last** dotted segment is the attribute, never a node: `steps.3.status=done`. The value is everything after the first `=`. Write a `"` as `&quot;`.

## Scaffold keys

The values of `new --set`.

```ebnf
scaffold-key   = name , "=" , scaffold-value                            (* bare: fills a placeholder *)
               | address , "." , attribute-name , "=" , scaffold-value ;  (* dotted: sets an attribute *)
scaffold-value = ? any text ? ;
```

A key with no dot is a **bare** key and fills the template placeholder of that name, verbatim. A key with a dot sets an attribute on the rendered document exactly as `set` does, so its value takes the same rule: no literal `"`. A key that matches nothing is an error.

## Container selectors

The value of `--into`, which names a plain container inside an already-addressed section.

```ebnf
selector   = tag , [ ":" , ordinal ] | "#" , element-id ;
tag        = letter , { letter | digit | "-" } ;
element-id = ? an id attribute on any element in the section ? ;
```

- `tag` alone is the **last** such element the section owns; `tag:n` is the n-th, 1-based.
- "Owns" excludes anything inside a nested section.
- `plan-section`, `plan-subsection` and `plan-header` are refused: the address reaches those.

## Filter expressions

The values of `--where`, `--has` and `--missing` on `query`, `next` and `index`.

```ebnf
where-expr   = field , filter-op , filter-value ;
filter-op    = ">=" | "<=" | "!=" | "~" | "^" | "=" | ">" | "<" ;
filter-value = filter-item , { "," , filter-item }  (* a list only after "=", "!=" or "^" *)
             | filter-text ;                       (* "~", ">=", "<=", ">", "<" take one value *)
filter-item  = ? text without "," ; surrounding spaces trimmed ? ;
filter-text  = ? any non-empty text ? ;
has-expr     = field ;                             (* --has: the field resolves a value *)
missing-expr = field ;                             (* --missing: it does not *)
```

| Operator | Means |
|---|---|
| `=` | equals one of the listed values |
| `!=` | equals none of them |
| `>=` `<=` `>` `<` | compares positions in the field's **declared order** |
| `~` | case-insensitive substring |
| `^` | a path the field holds is one of the listed paths or an ancestor of one, whole segments only; a backslash reads as `/` and a trailing `/` is ignored |

- The **leftmost** operator splits the expression; where two start at the same place the longer wins, so `>=` beats `>`. A field never holds an operator character, so the value may: `owner=a~b` compares `owner` with `a~b`. Field and value are trimmed.
- Every flag is repeatable, and they AND together, a second `--where` with the same operator on one field included: `status!=draft --where status!=review` excludes both.
- An unknown field, an empty field or value, or a value the field cannot hold is an error naming what is valid.
- `--where path…` is refused: narrow by path with the target glob.
- On a repeatable field, `=`, `!=`, `~` and `^` match per item, and the ordering operators are refused. `^` takes only a `string`, `list` or `path` field.
- An unset field satisfies only `--missing` and `!=`.

## Sort specs

The values of `--sort` and of a ranking's `order` entries.

```ebnf
sort-spec      = sort-key , { "," , sort-key } ;
sort-key       = field , [ ":" , sort-direction ] ;
sort-direction = "asc" | "desc" ;        (* default asc *)
```

A repeatable field is refused, because it has no single position, and so is a key with a second `:`. A document with no value for a key sorts last in both directions.

## Field lists

The value of `--fields`.

```ebnf
field-list = column , { "," , column } ;
column     = field | "path" ;
```

## Rankings

A ranking is JSON in the schema's `rankings` object, which maps a ranking's name to it. Its `where` uses the same conditions the filter flags parse into. A field holding an array of clauses ANDs them, as a repeated operator on one field does.

```ebnf
ranking       = "{" , [ ranking-member , [ "," , ranking-member ] ] , "}" ;  (* each key at most once *)
ranking-member = '"where": ' , where-object | '"order": ' , order-list ;
where-object  = "{" , [ condition , { "," , condition } ] , "}" ;
condition     = '"' , field , '": ' , ( clause | "[" , clause , { "," , clause } , "]" ) ;  (* every clause holds *)
clause        = "{" , op-entry , { "," , op-entry } , "}" ;
op-entry      = '"' , json-op , '": ' , json-literal ;
json-op       = "eq" | "ne" | "in" | "ge" | "le" | "gt" | "lt" | "contains" | "covers" | "set" ;
json-literal  = json-scalar | json-array ;   (* "set" takes only json-boolean *)
json-scalar   = json-string | json-number | json-boolean ;
json-array    = "[" , [ json-scalar , { "," , json-scalar } ] , "]" ;
json-string   = ? a JSON string ? ;
json-number   = ? a JSON number ? ;
json-boolean  = "true" | "false" ;
order-list    = "[" , [ order-entry , { "," , order-entry } ] , "]" ;
order-entry   = '"' , field , [ ":" , ( "asc" | "desc" ) ] , '"' ;
```

| JSON op | Flag form |
|---|---|
| `eq`, `in` | `=` (`in` takes an array) |
| `ne` | `!=` (a string or an array) |
| `ge` `le` `gt` `lt` | `>=` `<=` `>` `<` |
| `contains` | `~` |
| `covers` | `^` (a string or an array of paths) |
| `set: true` / `set: false` | `--has` / `--missing` |

Every operator but `set` compares a literal by its text, so `false` and `"false"`, or `3` and `"3"`, are the same literal: `"blocked": { "eq": false }` and `"blocked": { "eq": "false" }` mean one thing. `set` takes `true` or `false` only.

A missing `where` filters nothing; a missing `order` keeps path order. A ranking is validated when the schema is read, by the same code that runs it. A flag on a field the ranking filters replaces that field's conditions; `--sort` replaces `order` outright.

### As JSON Schema

The same ranking object, as a JSON Schema for one value of `rankings`. It checks shape only: whether a field exists, whether a literal is a value that field can hold, and whether an operator applies to it (`blocked` takes only `eq`, `in` and `ne`; a repeatable field takes no ordering operator) depend on the loaded schema, and `planr` checks them when it reads the schema.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "planr ranking",
  "type": "object",
  "additionalProperties": false,
  "properties": {
    "where": {
      "description": "field -> condition, or an array of conditions; every condition must hold",
      "type": "object",
      "propertyNames": { "pattern": "^[a-z][a-z0-9-]*$" },
      "additionalProperties": { "oneOf": [{ "$ref": "#/$defs/condition" }, { "type": "array", "minItems": 1, "items": { "$ref": "#/$defs/condition" } }] }
    },
    "order": {
      "description": "sort keys, most significant first; default direction asc",
      "type": "array",
      "items": { "type": "string", "pattern": "^[a-z][a-z0-9-]*(:(asc|desc))?$" }
    }
  },
  "$defs": {
    "condition": {
      "type": "object",
      "minProperties": 1,
      "additionalProperties": false,
      "properties": {
        "eq":       { "$ref": "#/$defs/scalar" },
        "in":       { "type": "array", "items": { "$ref": "#/$defs/scalar" } },
        "ne":       { "oneOf": [{ "$ref": "#/$defs/scalar" }, { "type": "array", "items": { "$ref": "#/$defs/scalar" } }] },
        "ge":       { "$ref": "#/$defs/scalar" },
        "le":       { "$ref": "#/$defs/scalar" },
        "gt":       { "$ref": "#/$defs/scalar" },
        "lt":       { "$ref": "#/$defs/scalar" },
        "contains": { "$ref": "#/$defs/scalar" },
        "covers":   { "oneOf": [{ "type": "string" }, { "type": "array", "items": { "type": "string" } }] },
        "set":      { "type": "boolean" }
      }
    },
    "scalar": {
      "description": "compared by its text: false and \"false\" are the same literal",
      "type": ["string", "number", "boolean"]
    }
  }
}
```

## Schema file

The whole metadata schema file — the shipped `planr-schema.json` and a repo's `.claude/planr-schema.json` — as a JSON Schema. Point an editor at it to check a schema while writing one.

It checks everything that a single file decides on its own. Four checks need more than one file, or a value that only exists elsewhere, so `planr` makes them after the core and consumer files merge:

- a `tones` key must be one of that field's `values`;
- a `pairs` rule must name another field that is a single-valued enum, a key of the rule must be one of the declaring field's `values` or `*`, and each allowed value must be one of the other field's `values`;
- a `defaults` or `infer` value must be one its field can hold, and must name a declared field;
- a ranking's fields, literals and sort keys must exist and fit (see Rankings).

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "planr metadata schema",
  "type": "object",
  "additionalProperties": false,
  "properties": {
    "fields": {
      "description": "field name -> definition; a consumer field replaces the core field of the same name",
      "type": "object",
      "propertyNames": { "pattern": "^[a-z][a-z0-9-]*$", "not": { "enum": ["path", "blocked"] } },
      "additionalProperties": { "$ref": "#/$defs/field" }
    },
    "infer": {
      "description": "path rules, first match wins; a consumer's rules run before the core's",
      "type": "array",
      "items": { "$ref": "#/$defs/infer-rule" }
    },
    "defaults": {
      "description": "field -> value, the last source a field resolves from",
      "type": "object",
      "propertyNames": { "pattern": "^[a-z][a-z0-9-]*$" },
      "additionalProperties": { "type": ["string", "number"] }
    },
    "rankings": {
      "description": "ranking name -> ranking, run by next, and by query and index --rank",
      "type": "object",
      "propertyNames": { "pattern": "^[a-z][a-z0-9-]*$" },
      "additionalProperties": { "$ref": "#/$defs/ranking" }
    }
  },
  "$defs": {
    "field": {
      "type": "object",
      "additionalProperties": false,
      "required": ["type"],
      "properties": {
        "type":       { "enum": ["enum", "string", "list", "path", "date", "number"] },
        "values":     {
          "description": "the allowed values, in sort order",
          "type": "array", "minItems": 1, "uniqueItems": true,
          "items": { "type": "string", "pattern": "^(?!\\s)[^,\\r\\n\\t]+(?<!\\s)$" }
        },
        "min":        { "type": "number" },
        "max":        { "type": "number" },
        "repeatable": { "type": "boolean" },
        "from":       { "enum": ["header:title", "header:status", "header:date"] },
        "label":      { "type": "string", "pattern": "\\S" },
        "tones":      {
          "description": "value -> tone for the header chip",
          "type": "object",
          "additionalProperties": { "enum": ["danger", "warn", "info", "ok", "final", "muted"] }
        },
        "hidden":     { "type": "boolean" },
        "blocks":     { "type": "boolean" },
        "pairs":      {
          "description": "other field -> { value of this field, or * for the rest -> the values the other field may hold beside it }",
          "type": "object", "minProperties": 1,
          "propertyNames": { "pattern": "^[a-z][a-z0-9-]*$" },
          "additionalProperties": {
            "type": "object", "minProperties": 1,
            "additionalProperties": { "type": "array", "minItems": 1, "items": { "type": "string", "minLength": 1 } }
          }
        }
      },
      "allOf": [
        { "if": { "properties": { "type": { "const": "enum" } } },
          "then": { "required": ["values"] },
          "else": { "not": { "required": ["values"] } } },
        { "if": { "not": { "properties": { "type": { "const": "number" } } } },
          "then": { "not": { "anyOf": [{ "required": ["min"] }, { "required": ["max"] }] } } },
        { "if": { "required": ["tones"] },
          "then": { "properties": { "type": { "const": "enum" }, "repeatable": { "const": false } } } },
        { "if": { "required": ["pairs"] },
          "then": { "properties": { "type": { "const": "enum" }, "repeatable": { "const": false } } } },
        { "if": { "required": ["blocks"] },
          "then": { "properties": { "type": { "const": "path" } } } },
        { "if": { "required": ["from"] },
          "then": { "not": { "anyOf": [{ "required": ["label"] }, { "required": ["tones"] }, { "required": ["hidden"] }] } } }
      ]
    },
    "infer-rule": {
      "type": "object",
      "additionalProperties": false,
      "required": ["match", "set"],
      "properties": {
        "match": { "description": "a regular expression on the document's path", "type": "string", "minLength": 1 },
        "set":   {
          "type": "object", "minProperties": 1,
          "propertyNames": { "pattern": "^[a-z][a-z0-9-]*$" },
          "additionalProperties": { "type": ["string", "number"] }
        }
      }
    },
    "ranking": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "where": {
          "description": "field -> condition, or an array of conditions; every condition must hold",
          "type": "object",
          "propertyNames": { "pattern": "^[a-z][a-z0-9-]*$" },
          "additionalProperties": { "oneOf": [{ "$ref": "#/$defs/condition" }, { "type": "array", "minItems": 1, "items": { "$ref": "#/$defs/condition" } }] }
        },
        "order": {
          "description": "sort keys, most significant first; default direction asc",
          "type": "array",
          "items": { "type": "string", "pattern": "^[a-z][a-z0-9-]*(:(asc|desc))?$" }
        }
      }
    },
    "condition": {
      "type": "object",
      "minProperties": 1,
      "additionalProperties": false,
      "properties": {
        "eq":       { "$ref": "#/$defs/scalar" },
        "in":       { "type": "array", "items": { "$ref": "#/$defs/scalar" } },
        "ne":       { "oneOf": [{ "$ref": "#/$defs/scalar" }, { "type": "array", "items": { "$ref": "#/$defs/scalar" } }] },
        "ge":       { "$ref": "#/$defs/scalar" },
        "le":       { "$ref": "#/$defs/scalar" },
        "gt":       { "$ref": "#/$defs/scalar" },
        "lt":       { "$ref": "#/$defs/scalar" },
        "contains": { "$ref": "#/$defs/scalar" },
        "covers":   { "oneOf": [{ "type": "string" }, { "type": "array", "items": { "type": "string" } }] },
        "set":      { "type": "boolean" }
      }
    },
    "scalar": {
      "description": "compared by its text: false and \"false\" are the same literal",
      "type": ["string", "number", "boolean"]
    }
  }
}
```

## Template placeholders

```ebnf
placeholder         = "{{" , name , [ ":" , placeholder-default ] , "}}" ;
placeholder-default = ? any text without "}" ? ;
```

A bare `new --set name=value` fills it. With no value given, `{{name:default}}` becomes its default (possibly empty) and `{{name}}` is left literally. Template conventions are in `references/template-authoring.md`.
