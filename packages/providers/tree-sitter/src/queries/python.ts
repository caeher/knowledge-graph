/** Consultas Tree-sitter para Python. */
export const PYTHON_SYMBOL_QUERY = `
(function_definition
  name: (identifier) @name) @function

(class_definition
  name: (identifier) @name) @class
`;

export const PYTHON_IMPORT_QUERY = `
(import_statement) @import
(import_from_statement) @import
`;

export const PYTHON_HERITAGE_QUERY = `
(class_definition
  name: (identifier) @owner
  superclasses: (argument_list
    [(identifier) (attribute)] @name)) @extends
`;

export const PYTHON_CALL_QUERY = `
(call
  function: (identifier) @name) @call

(call
  function: (attribute
    object: [(identifier) (attribute)] @object
    attribute: (identifier) @name)) @call
`;
