/** Consultas Tree-sitter para TypeScript y TSX. */
export const TYPESCRIPT_SYMBOL_QUERY = `
(function_declaration
  name: (identifier) @name) @function

(generator_function_declaration
  name: (identifier) @name) @function

(class_declaration
  name: [(type_identifier) (identifier)] @name) @class

(abstract_class_declaration
  name: (type_identifier) @name) @class

(interface_declaration
  name: (type_identifier) @name) @interface

(method_definition
  name: (property_identifier) @name) @method

(method_signature
  name: (property_identifier) @name) @method

(variable_declarator
  name: (identifier) @name
  value: [(arrow_function) (function_expression) (generator_function)]) @function
`;

export const TYPESCRIPT_IMPORT_QUERY = `
(import_statement
  source: (string) @source) @import

(export_statement
  source: (string) @source) @reexport
`;

export const TYPESCRIPT_HERITAGE_QUERY = `
(class_declaration
  (class_heritage
    (extends_clause [(type_identifier) (identifier)] @name))) @extends

(abstract_class_declaration
  (class_heritage
    (extends_clause [(type_identifier) (identifier)] @name))) @extends

(class_declaration
  (class_heritage
    (implements_clause [(type_identifier) (identifier)] @name))) @implements

(abstract_class_declaration
  (class_heritage
    (implements_clause [(type_identifier) (identifier)] @name))) @implements

(interface_declaration
  (extends_type_clause [(type_identifier) (identifier)] @name)) @extends
`;

export const TYPESCRIPT_CALL_QUERY = `
(call_expression
  function: (identifier) @name) @call

(call_expression
  function: (member_expression
    object: [(identifier) (this)] @object
    property: (property_identifier) @name)) @call
`;
