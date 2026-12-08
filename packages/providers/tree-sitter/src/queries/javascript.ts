/** Consultas Tree-sitter para JavaScript y JSX. */
export const JAVASCRIPT_SYMBOL_QUERY = `
(function_declaration
  name: (identifier) @name) @function

(generator_function_declaration
  name: (identifier) @name) @function

(class_declaration
  name: (identifier) @name) @class

(method_definition
  name: (property_identifier) @name) @method

(variable_declarator
  name: (identifier) @name
  value: [(arrow_function) (function_expression) (generator_function)]) @function
`;

export const JAVASCRIPT_IMPORT_QUERY = `
(import_statement
  source: (string) @source) @import

(export_statement
  source: (string) @source) @reexport
`;

export const JAVASCRIPT_HERITAGE_QUERY = `
(class_declaration
  name: (identifier) @owner
  (class_heritage (identifier) @name)) @extends
`;

export const JAVASCRIPT_CALL_QUERY = `
(call_expression
  function: (identifier) @name) @call

(call_expression
  function: (member_expression
    object: [(identifier) (this)] @object
    property: (property_identifier) @name)) @call
`;
