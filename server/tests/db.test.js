import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { localReplicaUri, isLocalMongoUri } from '../src/config/db.js';

describe('localReplicaUri', () => {
  it('forces directConnection on a local single-member replica set', () => {
    const uri = 'mongodb://127.0.0.1:27018/shuddle_arena?replicaSet=rs0';
    assert.equal(
      localReplicaUri(uri),
      'mongodb://127.0.0.1:27018/shuddle_arena?replicaSet=rs0&directConnection=true',
    );
  });

  it('leaves an explicit directConnection untouched', () => {
    const uri = 'mongodb://localhost:27018/shuddle_arena?replicaSet=rs0&directConnection=true';
    assert.equal(localReplicaUri(uri), uri);
  });

  it('leaves a remote single-host URI untouched', () => {
    const uri = 'mongodb://user:pass@db.example.net:27017/shuddle_arena?replicaSet=rs0';
    assert.equal(localReplicaUri(uri), uri);
  });

  it('passes a multi-host seed list through instead of throwing', () => {
    const uri = 'mongodb://user:pass@h1.example.net:27017,h2.example.net:27017/shuddle_arena?tls=true&authSource=admin';
    assert.equal(localReplicaUri(uri), uri);
  });

  it('passes an SRV URI through untouched', () => {
    const uri = 'mongodb+srv://user:pass@cluster.example.net/shuddle_arena?retryWrites=true';
    assert.equal(localReplicaUri(uri), uri);
  });
});

describe('isLocalMongoUri', () => {
  it('accepts localhost aliases', () => {
    assert.equal(isLocalMongoUri('mongodb://127.0.0.1:27018/shuddle_arena?replicaSet=rs0'), true);
    assert.equal(isLocalMongoUri('mongodb://localhost:27017/shuddle_arena'), true);
  });

  it('rejects remote and multi-host URIs without throwing', () => {
    assert.equal(isLocalMongoUri('mongodb://user:pass@db.example.net:27017/shuddle_arena'), false);
    assert.equal(isLocalMongoUri('mongodb://user:pass@h1.example.net:27017,h2.example.net:27017/shuddle_arena'), false);
    assert.equal(isLocalMongoUri('mongodb+srv://user:pass@cluster.example.net/shuddle_arena'), false);
    assert.equal(isLocalMongoUri('not a uri'), false);
  });
});
