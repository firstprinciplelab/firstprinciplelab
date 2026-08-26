
@extends('layouts.app')

@section('title')
 Main features
@endsection

@section('css')
<x-view.assets.styles></x-view.assets.styles>
@endsection

@section('meta')
<x-view.partials.meta></x-view.partials.meta>
@endsection

@section('sidebar-nav')
<x-view.partials.sidebar-nav></x-view.partials.sidebar-nav>
@endsection

@section('navbar')
@endsection

@section('content')
<x-view.main-features-content></x-view.main-features-content>
@endsection

@section('footer')
<x-view.partials.footer></x-view.partials.footer>
@endsection

@section('js')
<x-view.assets.scripts></x-view.assets.scripts>
@endsection
