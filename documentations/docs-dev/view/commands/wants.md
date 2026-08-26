@props([
    'items' => [],
])

<ul {{ attributes.class('file-tree-text js-file-tree-text') }}>
    @foreach (items in node)
        <x-file-tree-text-node :node="node" />
    @endforeach
</ul>
