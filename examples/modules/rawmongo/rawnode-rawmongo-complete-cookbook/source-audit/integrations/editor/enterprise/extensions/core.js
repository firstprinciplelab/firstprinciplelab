const node=(name,group,extra={})=>Object.freeze({name,group,...extra});
const mark=(name,extra={})=>Object.freeze({name,...extra});

export const coreEditorExtension=Object.freeze({
  name:'rawnode.core', version:'3.0.0', priority:0,
  capabilities:['document','text','nested-blocks','safe-rendering'],
  nodes:[
    node('paragraph','text',{text:true}), node('heading','text',{text:true,attrs:{level:{default:2,min:1,max:6}}}),
    node('blockquote','container',{children:true}), node('codeBlock','text',{text:true,attrs:{language:{default:null}}}),
    node('bulletList','container',{children:true}), node('orderedList','container',{children:true,attrs:{start:{default:1}}}),
    node('listItem','container',{children:true}), node('taskList','container',{children:true}),
    node('taskItem','container',{children:true,attrs:{checked:{default:false}}}), node('table','container',{children:true}),
    node('tableRow','container',{children:true}), node('tableCell','container',{children:true,attrs:{header:{default:false},colspan:{default:1},rowspan:{default:1}}}),
    node('image','atom',{attrs:{src:{required:true},alt:{default:''},title:{default:''},width:{default:null},height:{default:null}}}),
    node('embed','atom',{attrs:{provider:{required:true},url:{required:true},data:{default:{}}}}),
    node('horizontalRule','atom'), node('hardBreak','atom'), node('callout','container',{children:true,attrs:{tone:{default:'info'},title:{default:''}}}),
    node('columns','container',{children:true}), node('column','container',{children:true,attrs:{width:{default:null}}}),
    node('details','container',{children:true,attrs:{summary:{default:'Details'},open:{default:false}}}),
  ],
  marks:[
    mark('bold'),mark('italic'),mark('underline'),mark('strike'),mark('code'),mark('highlight',{attrs:{color:{default:null}}}),
    mark('link',{attrs:{href:{required:true},title:{default:null},target:{default:null},rel:{default:'noopener noreferrer'}}}),
    mark('subscript'),mark('superscript'),
  ],
  commands:[
    {name:'undo',execute:({history})=>history?.undo?.()}, {name:'redo',execute:({history})=>history?.redo?.()},
    {name:'save',async execute({editor}){return editor?.save?.();}},
    {name:'toggleBold',execute:({editor})=>editor?.commands?.toggleMark?.('bold')},
    {name:'toggleItalic',execute:({editor})=>editor?.commands?.toggleMark?.('italic')},
  ],
});
